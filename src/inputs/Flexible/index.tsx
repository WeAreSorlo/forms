import { useFieldContext } from '@/components/Field'
import { Icon } from '@/components/Icons'
import { Item, ItemFields, seedOf, summaryOf, useItems } from '@/components/Items'
import { t } from '@/i18n'
import { FieldSchema } from '@/types/fields'
import {
  InputCategory,
  InputComponent,
  InputDescription,
  InputFormatValue,
  InputName,
  InputOptionFields,
  InputPickValue,
  InputPrepareSchema,
  InputRenderValue,
  InputTypeValue,
  InputValidateChildren,
  InputValidateValue,
} from '@/types/inputs'
import { createId, validateSchema } from '@/utils/inputs'
import { validationMessage } from '@/utils/messages'
import { isEmptyValue, validationError, validationSuccess } from '@/utils/validation'
import { useMemo, useRef, useState } from 'react'

// A block holds its layout's field values plus _layout, the name of that layout
type Block = Record<string, any>

interface Layout {
  // A stable ID like a field's, e.g. lay_k3x9q2mz, while blocks keep naming their layout in _layout
  id?: string
  name: string
  label?: string
  fields?: Array<FieldSchema>
}

export const name: InputName = () => 'Flexible content'

export const description: InputDescription = () =>
  'Lets editors build content from blocks, each using one of a set of layouts with its own fields.'

export const category: InputCategory = () => 'Layout'

export const optionFields: InputOptionFields = () => {
  return [
    {
      label: 'Layouts',
      name: 'layouts',
      type: 'repeater',
      required: true,
      options: {
        minimum: 1,
        fields: [
          {
            label: 'Label',
            name: 'label',
            type: 'text',
            required: true,
            width: 50,
          },
          {
            label: 'Name',
            name: 'name',
            type: 'identifier',
            required: true,
            width: 50,
            options: {
              source: 'label',
              format: 'snake',
            },
          },
          {
            label: 'Fields',
            name: 'fields',
            type: 'schemabuilder',
          },
        ],
      },
    },
  ]
}

// Give layouts added in the schema builder their IDs, keeping the IDs of existing ones
export const prepareSchema: InputPrepareSchema = (schema) => {
  const layouts: Array<Layout> = schema.options?.layouts
  if (!Array.isArray(layouts)) return schema

  const withIds = layouts.map((layout) => ({ ...layout, id: layout?.id || createId('lay') }))
  return { ...schema, options: { ...schema.options, layouts: withIds } }
}

// The field's layouts by name, skipping any without one
const layoutsOf = (options?: Record<string, any>): Map<string, Layout> => {
  const layouts: Array<Layout> = Array.isArray(options?.layouts) ? options.layouts : []
  return new Map(layouts.filter((layout) => layout?.name).map((layout) => [layout.name, layout] as const))
}

export const validateValue: InputValidateValue = (value, schema) => {
  schema = validateSchema(schema)

  // Return early if the value is empty and the field is optional
  if (!schema.required && isEmptyValue(value)) {
    return validationSuccess(value)
  }

  // Check for an empty value
  if (schema.required && isEmptyValue(value)) {
    return validationError(value, validationMessage(schema, 'required'))
  }

  // Every block must use one of the field's layouts
  const layouts = layoutsOf(schema.options)
  if (!Array.isArray(value) || value.some((block) => !layouts.has(block?._layout))) {
    return validationError(value, validationMessage(schema, 'invalid'))
  }

  return validationSuccess(value)
}

// Validate every block's fields against its own layout
export const validateChildren: InputValidateChildren = (value, schema, validateFields) => {
  const layouts = layoutsOf(schema.options)
  const blocks: Array<Block> = Array.isArray(value) ? value : []
  return blocks.map((block) => validateFields(layouts.get(block?._layout)?.fields || [], block || {}))
}

// Keep the blocks whose layout still exists, with only that layout's fields
export const pickValue: InputPickValue = (value, schema, pickFields) => {
  if (!Array.isArray(value)) return undefined
  const layouts = layoutsOf(schema.options)
  return value
    .filter((block) => layouts.has(block?._layout))
    .map((block) => ({ ...pickFields(layouts.get(block._layout)?.fields || [], block), _layout: block._layout }))
}

// A union of every layout's blocks, so checking _layout narrows a block to its layout's fields
export const typeValue: InputTypeValue = (schema, typeFields) => {
  const blocks = [...layoutsOf(schema.options).values()].map((layout) => {
    return `{ _layout: ${JSON.stringify(layout.name)} } & ${typeFields(layout.fields || [])}`
  })
  return `Array<${blocks.join(' | ') || 'never'}>`
}

export const formatValue: InputFormatValue = (value, schema) => {
  schema = validateSchema(schema)
  const validation = validateValue(value, schema)
  return validation.isValid ? JSON.stringify(validation.value, null, 2) : null
}

export const renderValue: InputRenderValue = (value, schema) => {
  return <>{formatValue(value, schema)}</>
}

const Component: InputComponent = function () {
  const { options, readonly, disabled } = useFieldContext()
  const locked = readonly || disabled

  const layouts = useMemo(() => layoutsOf(options), [options])
  const choices = [...layouts.values()]
  // What its add button says, such as Add action, set in code rather than in the schema builder
  const addLabel = typeof options?.addLabel === 'string' && options.addLabel
  const list = useItems(validateValue)

  // With several layouts, Add block shows a button for each
  const [choosing, setChoosing] = useState(false)
  const addRef = useRef<HTMLButtonElement>(null)

  const addBlock = (layout: Layout) => {
    list.add({ ...seedOf(layout.fields || []), _layout: layout.name })
    setChoosing(false)
    addRef.current?.focus()
  }

  return (
    <div className='sorlo-input__flexible sorlo-items'>
      {list.items.map((block, index) => {
        const layout = layouts.get(block?._layout)
        const number = index + 1

        return (
          <Item
            key={`${list.version}-${index}`}
            title={layout ? layout.label || layout.name : t('ui.invalidFieldType')}
            summary={layout && summaryOf(layout.fields || [], block)}
            open={list.collapsed.isOpen(index)}
            onToggle={() => list.collapsed.toggle(index)}
            index={index}
            total={list.items.length}
            locked={locked}
            labels={{
              up: t('ui.moveBlockUp', { number }),
              down: t('ui.moveBlockDown', { number }),
              remove: t('ui.removeBlock', { number }),
            }}
            onMove={(offset) => list.move(index, offset)}
            onRemove={() => list.remove(index)}
          >
            {layout && (
              <ItemFields
                index={index}
                fields={layout.fields || []}
                item={block}
                valid={list.validity[index]}
                setItem={list.setItem}
                setItemValid={list.setItemValid}
              />
            )}
          </Item>
        )
      })}
      {choices.length >= 1 && (
        <div className='sorlo-add'>
          {choices.length === 1 ? (
            <button
              ref={addRef}
              className='sorlo-button sorlo-button--quiet'
              type='button'
              disabled={locked}
              onClick={() => addBlock(choices[0])}
            >
              <Icon name='plus' />
              {addLabel || t('ui.addBlock', { layout: choices[0].label || choices[0].name })}
            </button>
          ) : (
            <>
              <button
                ref={addRef}
                className='sorlo-button sorlo-button--quiet'
                type='button'
                disabled={locked}
                aria-expanded={choosing}
                onClick={() => setChoosing((old) => !old)}
              >
                <Icon name='plus' />
                {addLabel || t('ui.chooseBlock')}
              </button>
              {choosing &&
                choices.map((layout) => (
                  <button key={layout.name} className='sorlo-button' type='button' onClick={() => addBlock(layout)}>
                    {layout.label || layout.name}
                  </button>
                ))}
            </>
          )}
        </div>
      )}
    </div>
  )
}

export default Component
