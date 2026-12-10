import { useFieldContext } from '@/components/Field'
import Fieldset, {
  OnMessagesChangeCallback,
  OnValidityChangeCallback,
  OnValuesChangeCallback,
} from '@/components/Fieldset'
import { Icon, IconButton } from '@/components/Icons'
import { moved } from '@/components/Items'
import Modal from '@/components/Modal'
import { FieldReportContext, FieldScopeContext, FormStaticContext, useFormStaticContext } from '@/context/FormProvider'
import { t } from '@/i18n'
import { FieldMessages, FieldSchema } from '@/types/fields'
import {
  Input,
  InputCategory,
  InputComponent,
  InputCoreFields,
  InputDescription,
  InputFormatValue,
  InputName,
  InputRenderValue,
  InputTypeValue,
  InputValidateValue,
} from '@/types/inputs'
import { normaliseConditions } from '@/utils/conditions'
import { conditionScope, createId, validateInputSchemaFields, validateSchema, validateValues } from '@/utils/inputs'
import { validationMessage } from '@/utils/messages'
import { isEmptyValue, validationError, validationSuccess } from '@/utils/validation'
import isEqual from 'lodash/isEqual.js'
import { Dispatch, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'

export const name: InputName = () => 'Schema Builder'

export const description: InputDescription = () => 'An intuitive interface for building form schemas.'

export const category: InputCategory = () => 'Layout'

export const coreFields: InputCoreFields = () => {
  return [] // Prevent's its self from appearing in fields list
}

export const validateValue: InputValidateValue = (value, schema) => {
  schema = validateSchema(schema)

  // Return early if the value is empty and the field is optional, e.g. a group with no fields yet
  if (!schema.required && isEmptyValue(value)) {
    return validationSuccess(value)
  }

  // Check for an empty value
  if (schema.required && isEmptyValue(value)) {
    return validationError(value, validationMessage(schema, 'required'))
  }

  if (!Array.isArray(value)) {
    return validationError(value, validationMessage(schema, 'invalid'))
  }

  return validationSuccess(value)
}

// A list of field schemas
export const typeValue: InputTypeValue = () => 'Array<Record<string, unknown>>'

export const formatValue: InputFormatValue = (value, schema) => {
  schema = validateSchema(schema)
  const validation = validateValue(value, schema)
  return validation.isValid ? JSON.stringify(validation.value, null, 2) : null
}

export const renderValue: InputRenderValue = (value, schema) => {
  return <>{formatValue(value, schema)}</>
}

// Let the field's input finish its schema, e.g. giving new flexible layouts their IDs
const prepareSchema = (input: Input, schema: FieldSchema) => {
  return input.prepareSchema ? input.prepareSchema(schema) : schema
}

// Fill unset fields with their defaults, including those in groups such as options, e.g. a matrix's minimum rows,
// so the editor saves the values it shows
const withDefaults = (schema: Array<FieldSchema>, values: Record<string, any>): Record<string, any> => {
  const merged = { ...values }

  for (const field of schema) {
    if (field.type === 'group') {
      const group = withDefaults(field.options?.fields || [], merged[field.name] || {})
      if (Object.keys(group).length >= 1) merged[field.name] = group
    } else if (merged[field.name] === undefined && field.defaultValue !== undefined) {
      merged[field.name] = field.defaultValue
    }
  }

  return merged
}

// The fields at each level around a field being edited, outermost first, which its conditions can test. An editor
// adds the fields beside its own, so a builder inside it, such as a group's, reaches those as well as its own.
const LevelsContext = createContext<Array<Array<FieldSchema>>>([])

// A rule's type for a field, by its input. Choice fields give their choices instead, and other fields are text.
const ruleTypes: Record<string, string> = {
  boolean: 'boolean',
  number: 'number',
  range: 'number',
  date: 'date',
  datetime: 'date',
}

// What a field's conditions can test, nearest first, the way conditions resolve a path: the fields beside it, then
// those of each level around it. A group's fields are tested through it, e.g. address.town. Fields without a value,
// such as content, are left out.
const conditionChoices = (levels: Array<Array<FieldSchema>>, inputs: Record<string, Input>) => {
  const choices = new Map<string, Record<string, any>>()

  const add = (fields: Array<FieldSchema>, path: string, label: string) => {
    for (const field of fields) {
      const input = inputs[field?.type]
      if (!field?.name || choices.has(path + field.name)) continue

      if (field.type === 'group') {
        add(field.options?.fields || [], `${path}${field.name}.`, `${label}${field.label || field.name} › `)
      } else if (!input?.typeValue || input.typeValue(field, () => '') !== undefined) {
        const listed: Array<any> = field.options?.choices || []
        const optionChoices = listed.flatMap((choice) => (choice?.choices?.length ? choice.choices : [choice]))
        choices.set(path + field.name, {
          value: path + field.name,
          label: label + (field.label || field.name),
          ...(['select', 'radio', 'checkbox'].includes(field.type)
            ? { choices: optionChoices.map((choice) => ({ value: choice?.value, label: choice?.label })) }
            : { type: ruleTypes[field.type] || 'text' }),
        })
      }
    }
  }

  for (const fields of [...levels].reverse()) add(fields, '', '')
  return [...choices.values()]
}

// The schema of a field's editor, listing what its conditional logic can test. Keyed by the list's contents, so an
// equal list never resets an open editor.
const useEditorSchema = (input: Input, levels: Array<Array<FieldSchema>>) => {
  const { inputs } = useFormStaticContext()
  const fieldChoices = conditionChoices(levels, inputs)
  const key = JSON.stringify(fieldChoices)

  return useMemo(() => {
    return validateInputSchemaFields(input).map((field) => {
      if (field.name !== 'conditions' || field.type !== 'conditions') return field
      return { ...field, options: { ...field.options, fieldChoices } }
    })
  }, [input, key])
}

const Component: InputComponent = function () {
  const { inputs } = useFormStaticContext()
  const { value, setValue } = useFieldContext()
  const fields: Array<FieldSchema> = Array.isArray(value) ? value : []

  // The inputs a field can be made from, leaving out those with no settings, such as the builder itself
  const inputEntries = useMemo(() => {
    return Object.entries(inputs).filter(([type, input]) => {
      return validateInputSchemaFields(input).length >= 1
    })
  }, [inputs])

  return (
    <div className='sorlo-input__schemabuilder'>
      {/* Each field at the width it takes in the form */}
      {fields.length > 0 && (
        <div className='sorlo-schemabuilder__fields'>
          {fields.map((valueSchema: FieldSchema, valueIndex) => {
            const valueInput = inputs[valueSchema.type]

            return (
              <div key={valueIndex} style={{ width: valueSchema.width ? `${valueSchema.width}%` : '100%' }}>
                {valueInput ? (
                  <EditValueItem
                    index={valueIndex}
                    fields={fields}
                    total={fields.length}
                    input={valueInput}
                    value={valueSchema}
                    setValue={setValue}
                  />
                ) : (
                  <div className='sorlo-schemabuilder__field'>{t('ui.invalidFieldType')}</div>
                )}
              </div>
            )
          })}
        </div>
      )}

      <AddField entries={inputEntries} fields={fields} setValue={setValue} />
    </div>
  )
}

// Add field, which opens a picker of the field types, then the editor of the type picked
function AddField({
  entries,
  fields,
  setValue,
}: {
  entries: Array<[string, Input]>
  fields: Array<FieldSchema>
  setValue: Dispatch<any>
}) {
  const { readonly, disabled } = useFieldContext()
  const [picking, setPicking] = useState(false)
  const [type, setType] = useState<string>()
  const addRef = useRef<HTMLButtonElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const input = entries.find(([entryType]) => entryType === type)?.[1]

  // Once the editor has closed and gone, focus goes back to Add field, which the open dialog wouldn't let it reach
  const editing = useRef(false)
  useEffect(() => {
    if (type) editing.current = true
    else if (editing.current) {
      editing.current = false
      addRef.current?.focus()
    }
  }, [type])

  // The picker closes before the editor opens, so each hands focus back to Add field
  return (
    <>
      <div className='sorlo-add'>
        <button
          ref={addRef}
          className='sorlo-button sorlo-button--quiet'
          type='button'
          disabled={readonly || disabled}
          onClick={() => setPicking(true)}
        >
          <Icon name='plus' />
          {t('ui.addField')}
        </button>
      </div>
      <Modal
        open={picking}
        onOpen={() => searchRef.current?.focus()}
        onClose={() => setPicking(false)}
        header={t('ui.addFieldTitle')}
        closeButton
      >
        {picking && (
          <FieldPicker
            entries={entries}
            searchRef={searchRef}
            onPick={(picked) => {
              setPicking(false)
              setType(picked)
            }}
          />
        )}
      </Modal>
      {type && input && (
        <CreateValueItem
          key={type}
          type={type}
          input={input}
          fields={fields}
          setValue={setValue}
          onClose={() => setType(undefined)}
        />
      )}
    </>
  )
}

// The field types, searched by name and description and filtered by category, where Enter picks the first shown
function FieldPicker({
  entries,
  searchRef,
  onPick,
}: {
  entries: Array<[string, Input]>
  searchRef: React.RefObject<HTMLInputElement | null>
  onPick: (type: string) => void
}) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState<string>()

  const categories = [...new Set(entries.map(([, input]) => input.category?.()).filter((name) => name))]
  // Types whose name matches come before those whose description does
  const query = search.trim().toLowerCase()
  const matches = (...texts: Array<string | undefined>) => texts.some((text) => text?.toLowerCase().includes(query))
  const inCategory = entries.filter(([, input]) => !category || input.category?.() === category)
  const named = inCategory.filter(([type, input]) => matches(type, input.name?.()))
  const shown = [...named, ...inCategory.filter((entry) => !named.includes(entry) && matches(entry[1].description?.()))]

  return (
    <div className='sorlo-picker'>
      <input
        ref={searchRef}
        className='sorlo-input'
        type='text'
        aria-label={t('ui.searchFieldTypes')}
        placeholder={t('ui.searchFieldTypes')}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && shown[0]) {
            event.preventDefault()
            onPick(shown[0][0])
          }
        }}
      />
      {categories.length > 1 && (
        <div className='sorlo-picker__categories'>
          {[undefined, ...categories].map((name) => (
            <button
              key={name ?? ''}
              className='sorlo-chip'
              type='button'
              aria-pressed={category === name}
              onClick={() => setCategory(name)}
            >
              {name ?? t('ui.allFieldTypes')}
            </button>
          ))}
        </div>
      )}
      {shown.length > 0 ? (
        <ul className='sorlo-picker__types'>
          {shown.map(([type, input]) => (
            <li key={type}>
              <button className='sorlo-picker__type' type='button' onClick={() => onPick(type)}>
                {input.icon?.()}
                <strong>{input.name?.() || type}</strong>
                <span>{input.description?.()}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className='sorlo-picker__empty' role='status'>
          {t('ui.noFieldTypes')}
        </p>
      )}
    </div>
  )
}

function CreateValueItem({
  type,
  input,
  fields,
  setValue,
  onClose,
}: {
  type: string
  input: Input
  fields: Array<FieldSchema>
  setValue: Dispatch<any>
  onClose: () => void
}) {
  // A new field's conditions can test every field in the builder
  const outer = useContext(LevelsContext)
  const levels = useMemo(() => [...outer, fields], [outer, fields])
  const schema = useEditorSchema(input, levels)

  const onSave = useCallback(
    (editorValues: Record<string, any>) => {
      const field = { id: createId('fld'), type, ...editorValues } as FieldSchema
      setValue((old: Array<FieldSchema>) => [...(old || []), prepareSchema(input, field)])
    },
    [setValue, type, input],
  )

  return (
    <LevelsContext.Provider value={levels}>
      <SchemaEditor
        open
        onClose={onClose}
        schema={schema}
        onSave={onSave}
        header={t('ui.newField', { type: input.name?.() || type })}
        description={input.description?.()}
      />
    </LevelsContext.Provider>
  )
}

function EditValueItem({
  index,
  fields,
  total,
  value,
  input,
  setValue,
}: {
  index: number
  fields: Array<FieldSchema>
  total: number
  value: FieldSchema
  input: Input
  setValue: Dispatch<any>
}) {
  const { readonly, disabled } = useFieldContext()
  const locked = readonly || disabled
  const [open, setOpen] = useState(false)

  // Its conditions can test the fields beside it, but not itself
  const outer = useContext(LevelsContext)
  const levels = useMemo(() => [...outer, fields.toSpliced(index, 1)], [outer, fields, index])
  const schema = useEditorSchema(input, levels)

  // Conditions show as groups whatever shape they were written in, such as a flat list with conditionsMode
  const conditions = useMemo(() => value.conditions && normaliseConditions(value).map((rules) => ({ rules })), [value])

  const values = useMemo(() => {
    const valueRecord: Record<string, any> = { ...value, conditions }
    return Object.fromEntries(
      schema.map((item) => {
        return [item.name, valueRecord[item.name] ?? item.defaultValue]
      }),
    )
  }, [schema, value, conditions])

  const label = useMemo(() => {
    if (value.name && value.label) {
      return `${value.label} (${value.name})`
    } else if (!value.name && value.label) {
      return value.label
    } else if (value.name && !value.label) {
      return value.name
    }

    return value.type
  }, [value.name, value.label, value.type])

  const onSave = useCallback(
    (editorValues: Record<string, any>) => {
      // Keep the field's ID and the keys the editor doesn't show, such as readonly, giving an ID to fields from
      // schemas written without them. Conditions stay as they were written unless they're edited, which saves them
      // as groups that need no conditionsMode.
      const { conditionsMode, ...rest } = value
      const field = (
        isEqual(editorValues.conditions ?? [], conditions ?? [])
          ? { id: value.id ?? createId('fld'), ...value, ...editorValues, conditions: value.conditions }
          : { id: value.id ?? createId('fld'), ...rest, ...editorValues }
      ) as FieldSchema
      setValue((old: Array<FieldSchema>) => {
        const newValue = [...(old || [])]
        newValue[index] = prepareSchema(input, field)
        return newValue
      })
    },
    [setValue, index, input, value, conditions],
  )

  const onDelete = useCallback(() => {
    setValue((old: Array<FieldSchema>) => (old || []).toSpliced(index, 1))
  }, [setValue, index])

  const onMove = useCallback(
    (offset: number) => setValue((old: Array<FieldSchema>) => moved(old || [], index, offset)),
    [setValue, index],
  )

  const field = value.label || value.name || value.type

  // The row's button opens the editor and stays mounted when it closes, so the browser can return focus to it. Its
  // name reads as the label, then the name in brackets, such as Title (title).
  return (
    <LevelsContext.Provider value={levels}>
      <div className='sorlo-schemabuilder__field'>
        <div className='sorlo-schemabuilder__meta'>
          <button className='sorlo-schemabuilder__edit' type='button' disabled={locked} onClick={() => setOpen(true)}>
            <strong>{field}</strong>
            {value.label && value.name && (
              <>
                {' '}
                <code className='sorlo-schemabuilder__name'>
                  <span className='sorlo-visually-hidden'>(</span>
                  {value.name}
                  <span className='sorlo-visually-hidden'>)</span>
                </code>
              </>
            )}
          </button>
          <span className='sorlo-badge'>{input.name?.() || value.type}</span>
          {value.required && <span className='sorlo-badge'>{t('ui.required')}</span>}
          {!!conditions?.length && <span className='sorlo-badge'>{t('ui.conditional')}</span>}
        </div>
        <div className='sorlo-actions'>
          <IconButton
            icon='arrowUp'
            label={t('ui.moveFieldUp', { field })}
            disabled={locked || index === 0}
            onClick={() => onMove(-1)}
          />
          <IconButton
            icon='arrowDown'
            label={t('ui.moveFieldDown', { field })}
            disabled={locked || index === total - 1}
            onClick={() => onMove(1)}
          />
          <IconButton icon='trash' danger label={t('ui.deleteField', { field })} disabled={locked} onClick={onDelete} />
        </div>
      </div>
      <SchemaEditor
        open={open}
        onClose={() => setOpen(false)}
        schema={schema}
        values={values}
        onSave={onSave}
        header={label}
        description={input.description?.()}
      />
    </LevelsContext.Provider>
  )
}

function SchemaEditor({
  open,
  onClose,
  header,
  description,
  schema,
  values,
  onSave,
}: {
  open: boolean
  onClose: () => void
  header: string
  description?: string
  schema: Array<FieldSchema>
  values?: Record<string, any>
  onSave: (value: Record<string, any>) => void
}) {
  const staticContext = useFormStaticContext()
  const { inputs } = staticContext
  const { readonly, disabled } = useFieldContext()
  const locked = readonly || disabled

  const mergedValues = useMemo(() => withDefaults(schema, values || {}), [schema, values])

  const [tempValue, setTempValue] = useState<Record<string, any>>(mergedValues)
  const [tempMessages, setTempMessages] = useState<Record<string, FieldMessages>>({})
  const [tempValidity, setTempValidity] = useState<Record<string, boolean | undefined>>({})
  const [validationCounter, setValidationCounter] = useState(0)

  const closeModal = () => {
    setTempMessages({})
    setTempValidity({})
    setValidationCounter(0)
    setTempValue(mergedValues)
    onClose()
  }

  // Start again from the field's values when they change, but not as the editor mounts, which an editor opened at
  // once does after its fields have filled in what they seed, such as a repeater's first item
  const synced = useRef(mergedValues)
  useEffect(() => {
    if (Object.is(synced.current, mergedValues)) return
    synced.current = mergedValues
    setTempValue(mergedValues)
  }, [mergedValues])

  const handleSave = () => {
    // Validate every field, including nested fields, and block the save while any are invalid, asking every field
    // in the editor to show its own messages as a form's validate does
    if (!validateValues(schema, tempValue, inputs, { environment: 'client' }).isValid) {
      setValidationCounter((old) => old + 1)
      return
    }

    onSave({ ...tempValue })
    closeModal()
  }

  // The editor counts its own validation passes, so fields in an editor opened after the form validated start clean
  const editorContext = useMemo(() => ({ ...staticContext, validationCounter }), [staticContext, validationCounter])

  const editorScopes = useMemo(() => [conditionScope(schema, tempValue || {}, inputs)], [schema, tempValue, inputs])

  const handleValuesChange: OnValuesChangeCallback = useCallback((field, value) => {
    setTempValue((old) => {
      if (Object.is(old?.[field], value)) return old
      return { ...old, [field]: value }
    })
  }, [])

  const handleMessagesChange: OnMessagesChangeCallback = useCallback((field, messages) => {
    setTempMessages((old) => {
      if (Object.is(old?.[field], messages)) return old
      return { ...old, [field]: messages }
    })
  }, [])

  const handleValidityChange: OnValidityChangeCallback = useCallback((field, valid) => {
    setTempValidity((old) => {
      if (Object.is(old?.[field], valid)) return old
      return { ...old, [field]: valid }
    })
  }, [])

  // Focus starts in the first field rather than on the close button before it
  const bodyRef = useRef<HTMLDivElement>(null)
  const focusFirst = () => bodyRef.current?.querySelector<HTMLElement>('input, select, textarea, button')?.focus()

  // Cancel and Save sit in the footer, so they stay in view while a long editor scrolls
  return (
    <Modal
      open={open}
      onOpen={focusFirst}
      onClose={closeModal}
      header={header}
      closeButton
      footer={
        <div className='sorlo-modal__actions'>
          <button className='sorlo-button' type='button' onClick={closeModal}>
            {t('ui.cancel')}
          </button>
          <button className='sorlo-button sorlo-button--primary' type='button' disabled={locked} onClick={handleSave}>
            {t('ui.save')}
          </button>
        </div>
      }
    >
      {/* This condition prevents infinite rendering */}
      {open && (
        <div ref={bodyRef}>
          {description && <p className='sorlo-modal__description'>{description}</p>}
          {/* The editor's state is temporary, so keep its reports out of the
             form's messages and evaluate its conditions against its own values */}
          <FormStaticContext.Provider value={editorContext}>
            <FieldReportContext.Provider value={undefined}>
              <FieldScopeContext.Provider value={editorScopes}>
                <Fieldset
                  schema={schema}
                  values={tempValue}
                  messages={tempMessages}
                  validity={tempValidity}
                  onValuesChange={handleValuesChange}
                  onMessagesChange={handleMessagesChange}
                  onValidityChange={handleValidityChange}
                />
              </FieldScopeContext.Provider>
            </FieldReportContext.Provider>
          </FormStaticContext.Provider>
        </div>
      )}
    </Modal>
  )
}

export default Component
