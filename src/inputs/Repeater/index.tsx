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
  InputRenderValue,
  InputTypeValue,
  InputValidateChildren,
  InputValidateValue,
} from '@/types/inputs'
import { validateSchema } from '@/utils/inputs'
import { validationMessage } from '@/utils/messages'
import { isEmptyValue, validationError, validationSuccess } from '@/utils/validation'
import { useEffect, useMemo } from 'react'

type Row = Array<Record<string, any>>

export const name: InputName = () => 'Repeater'

export const description: InputDescription = () => 'Allows a set of fields to be repeated vertically OR horizontally.'

export const category: InputCategory = () => 'Layout'

export const optionFields: InputOptionFields = () => {
  return [
    {
      label: 'Fields',
      name: 'fields',
      type: 'schemabuilder',
    },
    {
      label: 'Minimum',
      name: 'minimum',
      type: 'number',
      required: false,
      defaultValue: 1,
      width: 50,
      options: {
        min: 0,
      },
    },
    {
      label: 'Maximum',
      name: 'maximum',
      type: 'number',
      required: false,
      width: 50,
      options: {
        min: 0,
      },
    },
    {
      label: 'Repeat direction',
      name: 'direction',
      type: 'select',
      options: {
        choices: [
          {
            value: 'y',
            label: 'Vertically',
          },
          {
            value: 'x',
            label: 'Horizontally',
          },
        ],
      },
    },
  ]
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

  if (!Array.isArray(value)) {
    return validationError(value, validationMessage(schema, 'invalid'))
  }

  // Validate the minimum number of items
  const min = schema.options?.minimum
  if (typeof min === 'number' && value.length < min) {
    return validationError(value, validationMessage(schema, 'minItems', { min }))
  }

  // Validate the maximum number of items
  const max = schema.options?.maximum
  if (typeof max === 'number' && value.length > max) {
    return validationError(value, validationMessage(schema, 'maxItems', { max }))
  }

  return validationSuccess(value)
}

// Validate the nested fields against every repeated item
export const validateChildren: InputValidateChildren = (value, schema, validateFields) => {
  const items: Row = Array.isArray(value) ? value : []
  return items.map((item) => validateFields(schema.options?.fields || [], item || {}))
}

// Pick only the nested fields' values for every item
export const pickValue: InputPickValue = (value, schema, pickFields) => {
  if (!Array.isArray(value)) return undefined
  return value.map((item) => pickFields(schema.options?.fields || [], item || {}))
}

// Type every item as an object of the nested fields
export const typeValue: InputTypeValue = (schema, typeFields) => `Array<${typeFields(schema.options?.fields || [])}>`

export const formatValue: InputFormatValue = (value, schema) => {
  schema = validateSchema(schema)
  const validation = validateValue(value, schema)
  return validation.isValid ? JSON.stringify(validation.value, null, 2) : null
}

export const renderValue: InputRenderValue = (value, schema) => {
  return <>{formatValue(value, schema)}</>
}

// A repeater lists its items as cards, each with its own header and actions: one above another, or side by side
// in a row that scrolls when it's horizontal
const Component: InputComponent = function () {
  const { options, readonly, disabled, value, setValue } = useFieldContext()
  const locked = readonly || disabled
  const horizontal = options?.direction === 'x'

  const fields: Array<FieldSchema> = useMemo(() => options?.fields || [], [options?.fields])
  const minimum = Math.max(Number(options?.minimum) || 0, 0)
  const maximum = Number(options?.maximum) || Infinity
  const list = useItems(validateValue)

  // Seed the minimum number of items when there is no value yet
  useEffect(() => {
    if (value === undefined && minimum >= 1) setValue(Array.from({ length: minimum }, () => seedOf(fields)))
  }, [value, minimum, fields, setValue])

  return (
    <div className={`sorlo-items${horizontal ? ' sorlo-items--horizontal' : ''}`}>
      {list.items.map((item, index) => {
        const number = index + 1

        return (
          <Item
            key={`${list.version}-${index}`}
            title={
              <>
                <span className='sorlo-visually-hidden'>{t('ui.item')}</span> {number}
              </>
            }
            summary={summaryOf(fields, item)}
            open={list.collapsed.isOpen(index)}
            onToggle={() => list.collapsed.toggle(index)}
            index={index}
            total={list.items.length}
            locked={locked}
            horizontal={horizontal}
            canRemove={list.items.length > minimum}
            labels={{
              up: t(horizontal ? 'ui.moveItemLeft' : 'ui.moveItemUp', { number }),
              down: t(horizontal ? 'ui.moveItemRight' : 'ui.moveItemDown', { number }),
              remove: t('ui.removeItem', { number }),
            }}
            onMove={(offset) => list.move(index, offset)}
            onRemove={() => list.remove(index)}
          >
            <ItemFields
              index={index}
              fields={fields}
              item={item}
              valid={list.validity[index]}
              setItem={list.setItem}
              setItemValid={list.setItemValid}
            />
          </Item>
        )
      })}
      {list.items.length < maximum && (
        <div className='sorlo-add'>
          <button
            className='sorlo-button sorlo-button--quiet'
            type='button'
            disabled={locked}
            onClick={() => list.add(seedOf(fields))}
          >
            <Icon name='plus' />
            {t('ui.addItem')}
          </button>
        </div>
      )}
    </div>
  )
}

export default Component
