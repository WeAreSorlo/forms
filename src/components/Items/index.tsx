import { useFieldContext } from '@/components/Field'
import Fieldset, { OnValidityChangeCallback, OnValuesChangeCallback } from '@/components/Fieldset'
import { Icon, IconButton } from '@/components/Icons'
import { useFormStaticContext } from '@/context/FormProvider'
import { FieldSchema } from '@/types/fields'
import { InputValidateValue } from '@/types/inputs'
import { useCallback, useEffect, useMemo, useState } from 'react'

type Values = Record<string, any>

// The list with the item at index moved by offset, or the list itself when that would leave its bounds
export const moved = <T,>(list: Array<T>, index: number, offset: number): Array<T> => {
  const target = index + offset
  if (target < 0 || target >= list.length) return list
  const next = [...list]
  const [item] = next.splice(index, 1)
  next.splice(target, 0, item)
  return next
}

// A new item's values: every field, so conditions inside it resolve against the item first, set to its default
export const seedOf = (fields: Array<FieldSchema>): Values => {
  return Object.fromEntries(fields.map((field) => [field.name, field.defaultValue]))
}

// The first text or number an item holds, which its header shows beside its title
export const summaryOf = (fields: Array<FieldSchema>, item?: null | Values) => {
  for (const field of fields) {
    const value = item?.[field.name]
    if ((typeof value === 'string' && value.trim()) || typeof value === 'number') return String(value)
  }
}

// Which items are collapsed, following them as they move. Checking the form opens them all, so every field's
// message shows and focus can reach it.
function useCollapsed(total: number) {
  const { validationCounter } = useFormStaticContext()
  const [collapsed, setCollapsed] = useState<Array<boolean>>([])
  useEffect(() => setCollapsed([]), [validationCounter])

  const all = (old: Array<boolean>) => Array.from({ length: total }, (_, index) => !!old[index])
  return {
    isOpen: (index: number) => !collapsed[index],
    toggle: (index: number) => setCollapsed((old) => all(old).with(index, !old[index])),
    move: (index: number, offset: number) => setCollapsed((old) => moved(all(old), index, offset)),
    remove: (index: number) => setCollapsed((old) => all(old).toSpliced(index, 1)),
  }
}

// A field holding a list of items, such as a repeater's or a flexible field's: their values, validity and order,
// with the field's own check and its items' validity reported as the field's
export function useItems(validateValue: InputValidateValue) {
  const { schema, value, setValue, setMessages, setValid } = useFieldContext()
  const items: Array<Values> = Array.isArray(value) ? value : []

  const [validity, setValidity] = useState<Record<string, boolean | undefined>>({})
  const collapsed = useCollapsed(items.length)

  // Bumped whenever items change position, remounting them so no item keeps another's messages
  const [version, setVersion] = useState(0)

  const setItem: OnValuesChangeCallback = useCallback(
    (field, item) => {
      setValue((old: Array<Values>) => {
        if (!Array.isArray(old)) return old
        return old.map((oldItem, index) => (index === Number(field) ? item : oldItem))
      })
    },
    [setValue],
  )

  const setItemValid: OnValidityChangeCallback = useCallback((field, valid) => {
    setValidity((old) => ({ ...old, [field]: valid }))
  }, [])

  const add = (item: Values) => setValue((old: Array<Values>) => [...(Array.isArray(old) ? old : []), item])

  const remove = (index: number) => {
    setValidity({})
    setVersion((old) => old + 1)
    collapsed.remove(index)
    setValue((old: Array<Values>) => (Array.isArray(old) ? old.toSpliced(index, 1) : []))
  }

  const move = (index: number, offset: number) => {
    setValidity({})
    setVersion((old) => old + 1)
    collapsed.move(index, offset)
    setValue((old: Array<Values>) => moved(Array.isArray(old) ? old : [], index, offset))
  }

  const validation = useMemo(
    () => (value !== undefined ? validateValue(value, schema) : null),
    [value, schema, validateValue],
  )

  useEffect(() => {
    if (!validation) return

    setMessages(validation.messages)

    if (validation.isValid === false || Object.values(validity).some((valid) => valid === false)) {
      setValid(false)
    } else if (validation.isValid === true) {
      setValid(true)
    }
  }, [validation, validity, setMessages, setValid])

  return { items, version, validity, collapsed, setItem, setItemValid, add, remove, move }
}

// An item's fields, as a group named by its index, so nested reports land under paths like 'blocks.0.title'
export function ItemFields({
  index,
  fields,
  item,
  valid,
  setItem,
  setItemValid,
}: {
  index: number
  fields: Array<FieldSchema>
  item: unknown
  valid?: boolean
  setItem: OnValuesChangeCallback
  setItemValid: OnValidityChangeCallback
}) {
  const schema = useMemo<Array<FieldSchema>>(() => {
    return [{ type: 'group', name: String(index), options: { fields } }]
  }, [index, fields])

  return (
    <Fieldset
      schema={schema}
      values={{ [index]: item }}
      validity={{ [index]: valid }}
      onValuesChange={setItem}
      onValidityChange={setItemValid}
    />
  )
}

// One item in a list: a header that shows and hides its fields, with the item's actions, then the fields
export function Item({
  title,
  summary,
  open,
  onToggle,
  index,
  total,
  locked,
  horizontal,
  canRemove = true,
  labels,
  onMove,
  onRemove,
  children,
}: {
  title: React.ReactNode
  summary?: string
  open: boolean
  onToggle: () => void
  index: number
  total: number
  locked?: boolean
  horizontal?: boolean
  canRemove?: boolean
  labels: { up: string; down: string; remove: string }
  onMove: (offset: number) => void
  onRemove: () => void
  children?: React.ReactNode
}) {
  return (
    <div className={`sorlo-item${open ? ' sorlo-item--open' : ''}`}>
      <div className='sorlo-item__header'>
        <button type='button' className='sorlo-item__toggle' aria-expanded={open} onClick={onToggle}>
          <span className='sorlo-item__chevron'>
            <Icon name={open ? 'chevronDown' : 'chevronRight'} />
          </span>
          <strong>{title}</strong>
          {/* Spaces between the parts keep them apart in the button's name, and take no room between flex items */}
          {summary && (
            <>
              {' '}
              <span className='sorlo-item__summary'>{summary}</span>
            </>
          )}
        </button>
        <div className='sorlo-actions'>
          <IconButton
            icon={horizontal ? 'arrowLeft' : 'arrowUp'}
            label={labels.up}
            disabled={locked || index === 0}
            onClick={() => onMove(-1)}
          />
          <IconButton
            icon={horizontal ? 'arrowRight' : 'arrowDown'}
            label={labels.down}
            disabled={locked || index === total - 1}
            onClick={() => onMove(1)}
          />
          <IconButton icon='trash' danger label={labels.remove} disabled={locked || !canRemove} onClick={onRemove} />
        </div>
      </div>
      <div className='sorlo-item__body' hidden={!open}>
        {children}
      </div>
    </div>
  )
}
