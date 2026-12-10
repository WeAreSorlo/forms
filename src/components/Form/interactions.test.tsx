// @vitest-environment jsdom
import Form, { FormHandle } from '@/components/Form'
import { FieldSchema } from '@/types/fields'
import { ValidationReport } from '@/types/inputs'
import { flattenValidationReport } from '@/utils/inputs'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createRef, useState } from 'react'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

afterEach(cleanup)

describe('form interactions', () => {
  it('reports messages under path keys as fields are validated', async () => {
    const ref = createRef<FormHandle>()
    let latestMessages: Record<string, any> = {}
    let latestValidity: Record<string, boolean | undefined> = {}

    render(
      <Form
        ref={ref}
        schema={[
          { type: 'text', name: 'first_name', label: 'First name', required: true },
          {
            type: 'group',
            name: 'address',
            label: 'Address',
            options: { fields: [{ type: 'text', name: 'town', label: 'Town', required: true }] },
          },
          {
            type: 'repeater',
            name: 'pets',
            label: 'Pets',
            options: { fields: [{ type: 'text', name: 'petname', label: 'Pet name', required: true }] },
          },
        ]}
        values={{ pets: [{ petname: '' }] }}
        onMessagesChange={(messages) => (latestMessages = messages)}
        onValidityChange={(validity) => (latestValidity = validity)}
      />,
    )

    let report: undefined | ValidationReport
    act(() => {
      report = ref.current?.validate()
    })

    // The report is available synchronously
    expect(report?.isValid).toBe(false)

    // Every field's messages arrive under its path
    await waitFor(() => {
      expect(latestMessages['first_name']).toEqual(['This field is required.'])
      expect(latestMessages['address.town']).toEqual(['This field is required.'])
      expect(latestMessages['pets.0.petname']).toEqual(['This field is required.'])
    })

    // Containers aggregate their nested fields validity
    await waitFor(() => {
      expect(latestValidity['address']).toBe(false)
      expect(latestValidity['pets']).toBe(false)
      expect(latestValidity['address.town']).toBe(false)
      expect(latestValidity['pets.0.petname']).toBe(false)
    })
  })

  it('reports and clears messages as a user types', async () => {
    let latestMessages: Record<string, any> = {}

    render(
      <Form
        schema={[{ type: 'text', name: 'first_name', label: 'First name', options: { minLength: 3 } }]}
        onMessagesChange={(messages) => (latestMessages = messages)}
      />,
    )

    const input = screen.getByLabelText(/First name/)

    fireEvent.change(input, { target: { value: 'ab' } })

    await waitFor(() => {
      expect(latestMessages['first_name']).toEqual(['This field requires a minimum of 3 character(s).'])
    })

    fireEvent.change(input, { target: { value: 'abc' } })

    await waitFor(() => {
      expect(latestMessages['first_name']).toEqual([])
    })
  })

  it('shows an applied server report inline until fields report for themselves', async () => {
    const ref = createRef<FormHandle>()

    render(
      <Form
        ref={ref}
        schema={[
          { type: 'text', name: 'username', label: 'Username' },
          {
            type: 'repeater',
            name: 'pets',
            label: 'Pets',
            options: { fields: [{ type: 'text', name: 'petname', label: 'Pet name', required: true }] },
          },
        ]}
        values={{ username: 'taken', pets: [{ petname: '' }] }}
      />,
    )

    // A report as a server would produce it, including a server only error
    act(() => {
      ref.current?.applyReport({
        isValid: false,
        fields: {
          username: { isValid: false, messages: ['Already taken.'] },
          pets: {
            isValid: false,
            messages: [],
            children: [
              { isValid: false, fields: { petname: { isValid: false, messages: ['This field is required.'] } } },
            ],
          },
        },
      })
    })

    // Both the top level and the nested message display inline
    await waitFor(() => {
      expect(screen.getByText('Already taken.')).toBeTruthy()
      expect(screen.getByText('This field is required.')).toBeTruthy()
    })

    // Editing the nested field clears its injected message through live validation
    fireEvent.change(screen.getByLabelText(/Pet name/), { target: { value: 'Rex' } })

    await waitFor(() => {
      expect(screen.queryByText('This field is required.')).toBeNull()
      expect(screen.getByText('Already taken.')).toBeTruthy()
    })
  })

  it('shows and hides fields as their conditions change', async () => {
    render(
      <Form
        schema={[
          { type: 'boolean', name: 'has_pets', label: 'Has pets', options: { message: 'Yes' } },
          {
            type: 'repeater',
            name: 'pets',
            label: 'Pets',
            conditions: [{ field: 'has_pets', operator: 'equals', value: true }],
            options: {
              fields: [
                { type: 'text', name: 'petname', label: 'Pet name' },
                {
                  type: 'text',
                  name: 'chip_id',
                  label: 'Chip ID',
                  conditions: [{ field: 'petname', operator: 'notEmpty' }],
                },
              ],
            },
          },
        ]}
        values={{ pets: [{ petname: '' }] }}
      />,
    )

    // The repeater is hidden until the boolean is checked
    expect(screen.queryByText('Pets')).toBeNull()

    fireEvent.click(screen.getByLabelText(/Yes/))

    await waitFor(() => {
      expect(screen.getByText('Pets')).toBeTruthy()
      expect(screen.getByLabelText(/Pet name/)).toBeTruthy()
    })

    // The nested field is hidden until its sibling has a value
    expect(screen.queryByLabelText(/Chip ID/)).toBeNull()

    fireEvent.change(screen.getByLabelText(/Pet name/), { target: { value: 'Rex' } })

    await waitFor(() => {
      expect(screen.getByLabelText(/Chip ID/)).toBeTruthy()
    })
  })

  it('matches conditions against defaults and untouched fields, as validation does', () => {
    const ref = createRef<FormHandle>()

    render(
      <Form
        ref={ref}
        schema={[
          { type: 'boolean', name: 'featured', label: 'Featured', defaultValue: true, options: { message: 'Yes' } },
          {
            type: 'text',
            name: 'note',
            label: 'Note',
            required: true,
            conditions: [{ field: 'featured', operator: 'equals', value: true }],
          },
          {
            type: 'repeater',
            name: 'links',
            label: 'Links',
            options: {
              fields: [
                { type: 'boolean', name: 'external', label: 'External', options: { message: 'Opens elsewhere' } },
                {
                  type: 'text',
                  name: 'rel',
                  label: 'Rel',
                  conditions: [{ field: 'external', operator: 'equals', value: false }],
                },
              ],
            },
          },
        ]}
        values={{ links: [{}] }}
      />,
    )

    // The default checks the box, and the item's untouched box counts as unchecked
    expect(screen.getByLabelText(/Note/)).toBeTruthy()
    expect(screen.getByLabelText(/Rel/)).toBeTruthy()

    // Validation counts the same fields, so the required note is on screen to fill in
    let report: undefined | ValidationReport
    act(() => {
      report = ref.current?.validate()
    })

    expect(report?.fields.note?.isValid).toBe(false)
  })

  it('removes path entries when fields unmount', async () => {
    const ref = createRef<FormHandle>()
    let latestMessages: Record<string, any> = {}

    render(
      <Form
        ref={ref}
        schema={[
          {
            type: 'repeater',
            name: 'pets',
            label: 'Pets',
            options: { fields: [{ type: 'text', name: 'petname', label: 'Pet name', required: true }] },
          },
        ]}
        values={{ pets: [{ petname: '' }] }}
        onMessagesChange={(messages) => (latestMessages = messages)}
      />,
    )

    act(() => {
      ref.current?.validate()
    })

    await waitFor(() => {
      expect(latestMessages['pets.0.petname']).toEqual(['This field is required.'])
    })

    fireEvent.click(screen.getByRole('button', { name: 'Remove item 1' }))

    await waitFor(() => {
      expect(latestMessages['pets.0.petname']).toBeUndefined()
    })
  })

  it('validates incomplete values, still showing what they are missing', async () => {
    const ref = createRef<FormHandle>()
    let latestMessages: Record<string, any> = {}

    const schema: Array<FieldSchema> = [
      { type: 'text', name: 'title', label: 'Title', required: true },
      { type: 'text', name: 'summary', label: 'Summary', options: { minLength: 10 } },
      {
        type: 'group',
        name: 'link',
        label: 'Link',
        options: { fields: [{ type: 'url', name: 'url', label: 'URL', required: true }] },
      },
    ]
    const form = (values: Record<string, any>) => (
      <Form ref={ref} schema={schema} values={values} onMessagesChange={(messages) => (latestMessages = messages)} />
    )

    const { rerender } = render(form({ summary: 'Short', link: {} }))

    let report: undefined | ValidationReport
    act(() => {
      report = ref.current?.validate({ allowIncomplete: true })
    })

    // Nothing unfinished fails the report, while every field shows its messages
    expect(report?.isValid).toBe(true)
    await waitFor(() => {
      expect(latestMessages['title']).toEqual(['This field is required.'])
      expect(latestMessages['summary']).toEqual(['This field requires a minimum of 10 character(s).'])
      expect(latestMessages['link.url']).toEqual(['This field is required.'])
    })

    act(() => {
      report = ref.current?.validate()
    })
    expect(report?.isValid).toBe(false)

    // A format still fails it, nested ones included
    rerender(form({ link: { url: 'nope' } }))
    act(() => {
      report = ref.current?.validate({ allowIncomplete: true })
    })
    expect(flattenValidationReport(report!).messages).toEqual({ 'link.url': ['A valid URL required.'] })
  })
})

describe('repeater interactions', () => {
  // Pricing plans whose button sits in a group
  const plans = (options: Record<string, any> = {}): Array<FieldSchema> => [
    {
      type: 'repeater',
      name: 'plans',
      label: 'Plans',
      options: {
        ...options,
        fields: [
          { type: 'text', name: 'name', label: 'Plan name' },
          {
            type: 'group',
            name: 'button',
            label: 'Button',
            options: { fields: [{ type: 'text', name: 'label', label: 'Button label' }] },
          },
        ],
      },
    },
  ]

  it('adds a row holding a group', async () => {
    let latestValues: Record<string, any> = {}

    render(<Form schema={plans()} onValuesChange={(values) => (latestValues = values)} />)

    fireEvent.click(screen.getByRole('button', { name: 'Add item' }))
    fireEvent.change(screen.getByLabelText(/Button label/), { target: { value: 'Buy now' } })

    // The untouched plan name is left unset, as in a new flexible block
    await waitFor(() => expect(latestValues.plans).toEqual([{ button: { label: 'Buy now' } }]))
  })

  it('seeds its minimum rows holding a group', () => {
    render(<Form schema={plans({ minimum: 1 })} />)

    expect(screen.getByLabelText(/Button label/)).toBeTruthy()
  })

  it('shows a saved row whose group is null', () => {
    render(<Form schema={plans()} values={{ plans: [{ name: 'Pro', button: null }] }} />)

    expect(screen.getByLabelText(/Button label/)).toBeTruthy()
  })

  it('collapses an item to its header, opening every item when the form is checked', async () => {
    const ref = createRef<FormHandle>()
    render(<Form ref={ref} schema={plans()} values={{ plans: [{ name: 'Pro' }, { name: 'Team' }] }} />)

    // The header names the item by its number and shows its first text
    const toggle = screen.getByRole('button', { name: 'Item 1 Pro' })
    expect(toggle.getAttribute('aria-expanded')).toBe('true')

    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(screen.getAllByLabelText<HTMLInputElement>(/Plan name/)[0].closest('[hidden]')).toBeTruthy()

    act(() => {
      ref.current?.validate()
    })
    await waitFor(() => expect(toggle.getAttribute('aria-expanded')).toBe('true'))
  })

  it('keeps its items within its minimum and maximum', async () => {
    let latestValues: Record<string, any> = {}

    render(
      <Form
        schema={plans({ minimum: 1, maximum: 2 })}
        values={{ plans: [{ name: 'Pro' }] }}
        onValuesChange={(values) => (latestValues = values)}
      />,
    )

    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Remove item 1' }).disabled).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Add item' }))
    await waitFor(() => expect(latestValues.plans).toHaveLength(2))
    expect(screen.queryByRole('button', { name: 'Add item' })).toBeNull()

    // The new item moves above the first, carrying its values with it
    fireEvent.change(screen.getAllByLabelText(/Plan name/)[1], { target: { value: 'Team' } })
    fireEvent.click(screen.getByRole('button', { name: 'Move item 2 up' }))
    await waitFor(() => expect(latestValues.plans.map((plan: any) => plan.name)).toEqual(['Team', 'Pro']))
  })
})

describe('horizontal repeater interactions', () => {
  const stats: Array<FieldSchema> = [
    {
      type: 'repeater',
      name: 'stats',
      label: 'Stats',
      options: { direction: 'x', fields: [{ type: 'text', name: 'label', label: 'Label' }] },
    },
  ]

  it('shows its items as cards that move left and right, keeping its value a list', async () => {
    let latestValues: Record<string, any> = {}

    render(
      <Form
        schema={stats}
        values={{ stats: [{ label: 'Visitors' }, { label: 'Orders' }] }}
        onValuesChange={(values) => (latestValues = values)}
      />,
    )

    expect(screen.getByRole('button', { name: 'Item 2 Orders' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Move item 2 left' }))
    await waitFor(() => expect(latestValues.stats).toEqual([{ label: 'Orders' }, { label: 'Visitors' }]))

    fireEvent.click(screen.getByRole('button', { name: 'Add item' }))
    await waitFor(() => expect(latestValues.stats).toHaveLength(3))
  })

  it('reports its items under their index', async () => {
    const ref = createRef<FormHandle>()
    let latestMessages: Record<string, any> = {}

    render(
      <Form
        ref={ref}
        schema={[
          {
            ...stats[0],
            options: { ...stats[0].options, fields: [{ type: 'text', name: 'label', label: 'Label', required: true }] },
          },
        ]}
        values={{ stats: [{ label: 'Visitors' }, { label: '' }] }}
        onMessagesChange={(messages) => (latestMessages = messages)}
      />,
    )

    act(() => {
      ref.current?.validate()
    })
    await waitFor(() => expect(latestMessages['stats.1.label']).toEqual(['This field is required.']))
  })
})

describe('matrix interactions', () => {
  const grid: Array<FieldSchema> = [
    {
      type: 'matrix',
      name: 'grid',
      label: 'Grid',
      options: { fields: [{ type: 'text', name: 'cell', label: 'Cell' }] },
    },
  ]

  it('adds a column from its header and rows from below it, removing each by its number', async () => {
    let latestValues: Record<string, any> = {}

    render(<Form schema={grid} onValuesChange={(values) => (latestValues = values)} />)

    // An empty matrix shows only Add row, since a column needs a row to sit in
    expect(screen.queryByRole('table')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Add row' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add column' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add row' }))
    await waitFor(() => expect(latestValues.grid).toEqual([[{}], [{}]]))

    fireEvent.change(screen.getAllByLabelText(/Cell/)[1], { target: { value: 'B' } })
    fireEvent.click(screen.getByRole('button', { name: 'Remove row 1' }))
    await waitFor(() => expect(latestValues.grid).toEqual([[{ cell: 'B' }]]))

    fireEvent.click(screen.getByRole('button', { name: 'Remove column 1' }))
    await waitFor(() => expect(latestValues.grid).toEqual([[]]))
  })

  it('moves rows up and down and columns left and right, carrying their cells', async () => {
    let latestValues: Record<string, any> = {}
    const cells = () => latestValues.grid.map((row: Array<any>) => row.map((cell) => cell.cell))

    render(
      <Form
        schema={grid}
        values={{
          grid: [
            [{ cell: 'A1' }, { cell: 'B1' }],
            [{ cell: 'A2' }, { cell: 'B2' }],
          ],
        }}
        onValuesChange={(values) => (latestValues = values)}
      />,
    )

    // The first row can't go up, nor the last column right
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Move row 1 up' }).disabled).toBe(true)
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Move column 2 right' }).disabled).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Move row 2 up' }))
    await waitFor(() =>
      expect(cells()).toEqual([
        ['A2', 'B2'],
        ['A1', 'B1'],
      ]),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Move column 1 right' }))
    await waitFor(() =>
      expect(cells()).toEqual([
        ['B2', 'A2'],
        ['B1', 'A1'],
      ]),
    )
  })
})

describe('identifier interactions', () => {
  const schema: Array<FieldSchema> = [
    { type: 'text', name: 'title', label: 'Title' },
    { type: 'identifier', name: 'slug', label: 'Slug', options: { source: 'title' } },
  ]

  const title = () => screen.getByLabelText(/Title/) as HTMLInputElement
  const slug = () => screen.getByLabelText(/Slug/) as HTMLInputElement

  it('follows its source until the slug is edited', async () => {
    render(<Form schema={schema} />)

    fireEvent.change(title(), { target: { value: 'Hello World' } })
    await waitFor(() => expect(slug().value).toBe('hello-world'))

    fireEvent.change(title(), { target: { value: 'Hello World Again' } })
    await waitFor(() => expect(slug().value).toBe('hello-world-again'))

    // A typed slug stops the following
    fireEvent.change(slug(), { target: { value: 'custom' } })
    fireEvent.change(title(), { target: { value: 'Something else' } })
    expect(slug().value).toBe('custom')
  })

  it('keeps a saved slug when the title changes', () => {
    render(<Form schema={schema} values={{ title: 'My Post', slug: 'my-post' }} />)

    fireEvent.change(title(), { target: { value: 'My Renamed Post' } })
    expect(slug().value).toBe('my-post')
  })

  it('keeps a saved slug that loads after the form renders', async () => {
    const { rerender } = render(<Form schema={schema} values={{}} />)
    rerender(<Form schema={schema} values={{ title: 'My Post', slug: 'my-post' }} />)
    await waitFor(() => expect(slug().value).toBe('my-post'))

    fireEvent.change(title(), { target: { value: 'My Renamed Post' } })
    expect(slug().value).toBe('my-post')
  })

  it('keeps a generated slug while a parent passes the values back', () => {
    const ref = createRef<FormHandle>()
    const requiredSlug = [schema[0], { ...schema[1], required: true }]
    let saved: Record<string, any> = {}

    function Editor() {
      const [values, setValues] = useState<Record<string, any>>({})
      saved = values
      return <Form ref={ref} schema={requiredSlug} values={values} onValuesChange={setValues} />
    }

    render(<Editor />)

    // Typed quickly, the second keystroke lands before the parent renders the slug the first one generated
    act(() => {
      fireEvent.change(title(), { target: { value: 'Hello' } })
      fireEvent.change(title(), { target: { value: 'Hello!' } })
    })

    let report: undefined | ValidationReport
    act(() => {
      report = ref.current?.validate()
    })

    expect(report?.isValid).toBe(true)
    expect(saved).toEqual({ title: 'Hello!', slug: 'hello' })
  })

  it('picks the source back up when the slug is cleared', async () => {
    render(<Form schema={schema} values={{ title: 'My Post', slug: 'old-slug' }} />)

    fireEvent.change(slug(), { target: { value: '' } })
    fireEvent.blur(slug())
    await waitFor(() => expect(slug().value).toBe('my-post'))

    fireEvent.change(title(), { target: { value: 'New Title' } })
    await waitFor(() => expect(slug().value).toBe('new-title'))
  })

  it('tidies an invalid value when the field loses focus', async () => {
    let latestMessages: Record<string, any> = {}

    render(
      <Form
        schema={[{ type: 'identifier', name: 'slug', label: 'Slug' }]}
        onMessagesChange={(messages) => (latestMessages = messages)}
      />,
    )

    fireEvent.change(slug(), { target: { value: 'My Custom Slug!' } })
    await waitFor(() => expect(latestMessages['slug']).toEqual(['A valid identifier required, e.g. my-page.']))

    fireEvent.blur(slug())
    await waitFor(() => {
      expect(slug().value).toBe('my-custom-slug')
      expect(latestMessages['slug']).toEqual([])
    })
  })

  it('leaves a valid value alone when the field loses focus', async () => {
    render(<Form schema={[{ type: 'identifier', name: 'key', label: 'Key', options: { format: 'camel' } }]} />)

    const key = () => screen.getByLabelText(/Key/) as HTMLInputElement

    fireEvent.change(key(), { target: { value: 'my HTTP server' } })
    fireEvent.blur(key())
    await waitFor(() => expect(key().value).toBe('myHttpServer'))

    // Valid camel case keeps its own casing rather than being reformatted
    fireEvent.change(key(), { target: { value: 'myHTTPServer' } })
    fireEvent.blur(key())
    expect(key().value).toBe('myHTTPServer')
  })

  it('follows the title in its own repeater item', async () => {
    render(
      <Form
        schema={[
          { type: 'text', name: 'title', label: 'Page title' },
          {
            type: 'repeater',
            name: 'sections',
            label: 'Sections',
            options: {
              fields: [
                { type: 'text', name: 'title', label: 'Section title' },
                { type: 'identifier', name: 'anchor', label: 'Anchor', options: { source: 'title', format: 'snake' } },
              ],
            },
          },
        ]}
        values={{ sections: [{ title: '' }, { title: '' }] }}
      />,
    )

    const anchors = () => screen.getAllByLabelText(/Anchor/) as Array<HTMLInputElement>

    fireEvent.change(screen.getAllByLabelText(/Section title/)[0], { target: { value: 'Getting Started' } })
    fireEvent.change(screen.getByLabelText(/Page title/), { target: { value: 'Docs Home' } })

    await waitFor(() => expect(anchors().map((anchor) => anchor.value)).toEqual(['getting_started', '']))
  })
})

describe('flexible interactions', () => {
  const schema: Array<FieldSchema> = [
    {
      type: 'flexible',
      name: 'blocks',
      label: 'Blocks',
      options: {
        layouts: [
          { name: 'hero', label: 'Hero', fields: [{ type: 'text', name: 'title', label: 'Title', required: true }] },
          { name: 'quote', label: 'Quote', fields: [{ type: 'text', name: 'quote', label: 'Quote text' }] },
        ],
      },
    },
  ]

  it('adds, edits, moves and deletes blocks', async () => {
    let latestValues: Record<string, any> = {}

    render(<Form schema={schema} onValuesChange={(values) => (latestValues = values)} />)

    // With two layouts, Add block offers a button for each
    for (const layout of ['Hero', 'Quote']) {
      fireEvent.click(screen.getByRole('button', { name: 'Add block' }))
      fireEvent.click(screen.getByRole('button', { name: layout }))
    }
    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: 'Welcome' } })

    await waitFor(() => {
      expect(latestValues.blocks).toEqual([{ _layout: 'hero', title: 'Welcome' }, { _layout: 'quote' }])
    })

    // Move the quote above the hero, then delete the hero
    fireEvent.click(screen.getByRole('button', { name: 'Move block 2 up' }))
    await waitFor(() => expect(latestValues.blocks.map((block: any) => block._layout)).toEqual(['quote', 'hero']))

    fireEvent.click(screen.getByRole('button', { name: 'Remove block 2' }))
    await waitFor(() => expect(latestValues.blocks).toEqual([{ _layout: 'quote' }]))
  })

  it('reports block fields under their path and marks the field invalid', async () => {
    const ref = createRef<FormHandle>()
    let latestMessages: Record<string, any> = {}
    let latestValidity: Record<string, boolean | undefined> = {}

    render(
      <Form
        ref={ref}
        schema={schema}
        values={{
          blocks: [
            { _layout: 'quote', quote: 'Hi' },
            { _layout: 'hero', title: '' },
          ],
        }}
        onMessagesChange={(messages) => (latestMessages = messages)}
        onValidityChange={(validity) => (latestValidity = validity)}
      />,
    )

    act(() => {
      ref.current?.validate()
    })

    await waitFor(() => {
      expect(latestMessages['blocks.1.title']).toEqual(['This field is required.'])
      expect(latestValidity['blocks']).toBe(false)
    })
  })

  it('clears block messages when blocks move rather than leaving them on the wrong block', async () => {
    render(
      <Form
        schema={schema}
        values={{
          blocks: [
            { _layout: 'hero', title: '' },
            { _layout: 'hero', title: 'Hi' },
          ],
        }}
      />,
    )

    fireEvent.change(screen.getAllByLabelText(/Title/)[0], { target: { value: 'x' } })
    fireEvent.change(screen.getAllByLabelText(/Title/)[0], { target: { value: '' } })
    await waitFor(() => expect(screen.getByText('This field is required.')).toBeTruthy())

    // The valid block moves to the top, where the old first block's message must not follow it
    fireEvent.click(screen.getByRole('button', { name: 'Move block 2 up' }))
    await waitFor(() => expect(screen.getAllByLabelText<HTMLInputElement>(/Title/)[0].value).toBe('Hi'))
    expect(screen.queryByText('This field is required.')).toBeNull()
  })

  it('shows a block whose layout no longer exists so it can be deleted', async () => {
    let latestValues: Record<string, any> = {}

    render(
      <Form
        schema={schema}
        values={{ blocks: [{ _layout: 'gallery', images: [] }] }}
        onValuesChange={(values) => (latestValues = values)}
      />,
    )

    expect(screen.getByText('Invalid field type.')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Remove block 1' }))
    await waitFor(() => expect(latestValues.blocks).toEqual([]))
  })

  it('names its add button by its addLabel option', () => {
    render(<Form schema={[{ ...schema[0], options: { ...schema[0].options, addLabel: 'Add action' } }]} />)

    fireEvent.click(screen.getByRole('button', { name: 'Add action' }))
    expect(screen.getByRole('button', { name: 'Hero' })).toBeTruthy()
  })

  it('shows a layout button for each layout from Add block, handing focus back once one is added', async () => {
    let latestValues: Record<string, any> = {}

    render(<Form schema={schema} onValuesChange={(values) => (latestValues = values)} />)

    const add = screen.getByRole('button', { name: 'Add block' })
    expect(screen.queryByRole('button', { name: 'Quote' })).toBeNull()

    fireEvent.click(add)
    expect(add.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Quote' }))

    await waitFor(() => expect(latestValues.blocks).toEqual([{ _layout: 'quote' }]))
    expect(add.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(add)

    // The block's header names its layout
    expect(screen.getByRole('button', { name: 'Quote' }).getAttribute('aria-expanded')).toBe('true')
  })
})

describe('schema builder interactions', () => {
  // jsdom has no dialog methods, so the editors open and close by their attribute alone
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true
    }
    HTMLDialogElement.prototype.close = function () {
      this.open = false
    }
  })

  const schema: Array<FieldSchema> = [{ type: 'schemabuilder', name: 'fields', label: 'Fields' }]

  // The innermost open editor, since a nested schema builder opens its editor inside its parent's
  const editor = () => within([...document.querySelectorAll<HTMLElement>('dialog[open]')].at(-1)!)
  const save = () => fireEvent.click(editor().getByRole('button', { name: 'Save' }))
  // Opens the picker from a builder's Add field, nested ones inside an editor included, giving the type's card
  const createButton = (container: Pick<typeof screen, 'getAllByRole'>, type: string) => {
    fireEvent.click(container.getAllByRole('button', { name: 'Add field' }).at(-1)!)
    return editor().getByText(type, { selector: 'button > strong' })
  }

  it('gives a new field an ID and a name that follows its label', async () => {
    let latestValues: Record<string, any> = {}

    render(<Form schema={schema} onValuesChange={(values) => (latestValues = values)} />)

    fireEvent.click(createButton(screen, 'Text'))
    fireEvent.change(editor().getByLabelText(/Field Label/), { target: { value: 'First Name' } })
    await waitFor(() => expect(editor().getByLabelText<HTMLInputElement>(/Field Name/).value).toBe('first_name'))
    save()

    await waitFor(() => expect(latestValues.fields).toHaveLength(1))
    expect(latestValues.fields[0]).toMatchObject({ type: 'text', name: 'first_name', label: 'First Name' })
    expect(latestValues.fields[0].id).toMatch(/^fld_[0-9a-z]{8}$/)
  })

  it('picks a field type from Add field by search, category or Enter', async () => {
    render(<Form schema={schema} />)

    const add = screen.getByRole('button', { name: 'Add field' })
    fireEvent.click(add)
    const types = () =>
      editor()
        .queryAllByText(/./, { selector: '.sorlo-picker__type > strong' })
        .map((type) => type.textContent)

    // Types whose name matches come before those whose description does, as a matrix's says repeated
    fireEvent.change(editor().getByLabelText('Search field types'), { target: { value: 'repea' } })
    expect(types()).toEqual(['Repeater', 'Matrix'])

    fireEvent.change(editor().getByLabelText('Search field types'), { target: { value: 'nothing like it' } })
    expect(editor().getByRole('status').textContent).toBe('No field types match.')

    // A category shows only its types
    fireEvent.change(editor().getByLabelText('Search field types'), { target: { value: '' } })
    fireEvent.click(editor().getByRole('button', { name: 'Choice' }))
    expect(editor().getByRole('button', { name: 'Choice' }).getAttribute('aria-pressed')).toBe('true')
    expect(types()).toContain('Checkbox (Multiple choice)')
    expect(types()).not.toContain('Text')

    // Enter picks the first type shown, opening its editor
    fireEvent.change(editor().getByLabelText('Search field types'), { target: { value: 'radio' } })
    fireEvent.keyDown(editor().getByLabelText('Search field types'), { key: 'Enter' })
    expect(screen.getByRole('dialog', { name: 'New Radio (Single choice) field' })).toBeTruthy()

    // Cancelling the editor hands focus back to Add field
    fireEvent.click(editor().getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(add)
  })

  it('lists fields with their type and badges, and moves and deletes them from their actions', async () => {
    let latestValues: Record<string, any> = {}

    render(
      <Form
        schema={schema}
        values={{
          fields: [
            { id: 'fld_title', type: 'text', name: 'title', label: 'Title', required: true, width: 50 },
            {
              id: 'fld_note',
              type: 'textarea',
              name: 'note',
              label: 'Note',
              conditions: [{ rules: [{ field: 'title', operator: 'equals', value: 'x' }] }],
            },
          ],
        }}
        onValuesChange={(values) => (latestValues = values)}
      />,
    )

    // Each row sits at its field's width, and says its type and whether it's required or conditional
    const title = screen
      .getByRole('button', { name: 'Title (title)' })
      .closest<HTMLElement>('.sorlo-schemabuilder__field')!
    expect(title.parentElement!.style.width).toBe('50%')
    expect(within(title).getByText('Text')).toBeTruthy()
    expect(within(title).getByText('Required')).toBeTruthy()
    expect(screen.getByText('Conditional')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Move Note up' }))
    await waitFor(() => expect(latestValues.fields.map((field: FieldSchema) => field.name)).toEqual(['note', 'title']))

    fireEvent.click(screen.getByRole('button', { name: 'Delete Note' }))
    await waitFor(() => expect(latestValues.fields.map((field: FieldSchema) => field.name)).toEqual(['title']))
  })

  it('blocks saving a name that would break dotted paths', async () => {
    let latestValues: Record<string, any> = {}

    render(<Form schema={schema} onValuesChange={(values) => (latestValues = values)} />)

    fireEvent.click(createButton(screen, 'Text'))
    fireEvent.change(editor().getByLabelText(/Field Name/), { target: { value: 'address.town' } })
    save()

    expect(editor().getByText('A valid identifier required, e.g. my_page.')).toBeTruthy()
    expect(latestValues.fields).toBeUndefined()

    fireEvent.change(editor().getByLabelText(/Field Name/), { target: { value: 'emailOptIn' } })
    save()
    await waitFor(() => expect(latestValues.fields?.[0].name).toBe('emailOptIn'))
  })

  it('keeps IDs as fields are renamed and moved, nested ones included', async () => {
    let latestValues: Record<string, any> = {}

    render(
      <Form
        schema={schema}
        values={{
          fields: [
            { id: 'fld_title', type: 'text', name: 'title', label: 'Title' },
            {
              id: 'fld_address',
              type: 'group',
              name: 'address',
              label: 'Address',
              options: { fields: [{ id: 'fld_town', type: 'text', name: 'town', label: 'Town' }] },
            },
          ],
        }}
        onValuesChange={(values) => (latestValues = values)}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Title (title)' }))
    fireEvent.change(editor().getByLabelText(/Field Name/), { target: { value: 'headline' } })
    save()

    // Rename the town inside the group, saving its editor and then the group's
    fireEvent.click(screen.getByRole('button', { name: 'Address (address)' }))
    fireEvent.click(editor().getByRole('button', { name: 'Town (town)' }))
    fireEvent.change(editor().getByLabelText(/Field Name/), { target: { value: 'city' } })
    save()
    save()

    fireEvent.click(screen.getByRole('button', { name: 'Move Address up' }))

    await waitFor(() => {
      expect(latestValues.fields.map(({ id, name }: FieldSchema) => [id, name])).toEqual([
        ['fld_address', 'address'],
        ['fld_title', 'headline'],
      ])
      expect(latestValues.fields[0].options.fields).toMatchObject([{ id: 'fld_town', name: 'city' }])
    })
  })

  it('keeps and gives IDs to fields in flexible layouts', async () => {
    let latestValues: Record<string, any> = {}

    render(
      <Form
        schema={schema}
        values={{
          fields: [
            {
              id: 'fld_blocks',
              type: 'flexible',
              name: 'blocks',
              label: 'Blocks',
              options: {
                layouts: [
                  {
                    name: 'hero',
                    label: 'Hero',
                    fields: [{ id: 'fld_heading', type: 'text', name: 'heading', label: 'Heading' }],
                  },
                ],
              },
            },
          ],
        }}
        onValuesChange={(values) => (latestValues = values)}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Blocks (blocks)' }))
    fireEvent.click(editor().getByRole('button', { name: 'Heading (heading)' }))
    fireEvent.change(editor().getByLabelText(/Field Name/), { target: { value: 'title' } })
    save()

    fireEvent.click(createButton(editor(), 'Text'))
    fireEvent.change(editor().getByLabelText(/Field Label/), { target: { value: 'Subtitle' } })
    await waitFor(() => expect(editor().getByLabelText<HTMLInputElement>(/Field Name/).value).toBe('subtitle'))
    save()
    save()

    await waitFor(() => expect(latestValues.fields?.[0].options.layouts[0].fields).toHaveLength(2))

    const [title, subtitle] = latestValues.fields[0].options.layouts[0].fields
    expect(latestValues.fields[0].id).toBe('fld_blocks')
    expect(title).toMatchObject({ id: 'fld_heading', name: 'title' })
    expect(subtitle.id).toMatch(/^fld_[0-9a-z]{8}$/)

    // The layout was written without an ID, so saving gives it one
    expect(latestValues.fields[0].options.layouts[0].id).toMatch(/^lay_[0-9a-z]{8}$/)
  })

  it('gives the layouts of a new flexible field their IDs', async () => {
    let latestValues: Record<string, any> = {}

    render(<Form schema={schema} onValuesChange={(values) => (latestValues = values)} />)

    fireEvent.click(createButton(screen, 'Flexible content'))
    fireEvent.change(editor().getByLabelText(/Field Label/), { target: { value: 'Blocks' } })

    // The layouts start with one layout, which needs a label
    fireEvent.change(editor().getByLabelText(/^Label/), { target: { value: 'Hero' } })
    fireEvent.click(createButton(editor(), 'Text'))
    fireEvent.change(editor().getByLabelText(/Field Label/), { target: { value: 'Title' } })
    await waitFor(() => expect(editor().getByLabelText<HTMLInputElement>(/Field Name/).value).toBe('title'))
    save()
    save()

    await waitFor(() => expect(latestValues.fields).toHaveLength(1))

    const [hero] = latestValues.fields[0].options.layouts
    expect(hero).toMatchObject({ name: 'hero', label: 'Hero' })
    expect(hero.id).toMatch(/^lay_[0-9a-z]{8}$/)
    expect(hero.fields[0].id).toMatch(/^fld_[0-9a-z]{8}$/)
  })

  it('keeps layout IDs when another layout is added', async () => {
    let latestValues: Record<string, any> = {}

    render(
      <Form
        schema={schema}
        values={{
          fields: [
            {
              id: 'fld_blocks',
              type: 'flexible',
              name: 'blocks',
              label: 'Blocks',
              options: {
                layouts: [
                  {
                    id: 'lay_hero',
                    name: 'hero',
                    label: 'Hero',
                    fields: [{ id: 'fld_heading', type: 'text', name: 'heading', label: 'Heading' }],
                  },
                ],
              },
            },
          ],
        }}
        onValuesChange={(values) => (latestValues = values)}
      />,
    )

    // Adding a layout rebuilds every layout
    fireEvent.click(screen.getByRole('button', { name: 'Blocks (blocks)' }))
    fireEvent.click(editor().getByRole('button', { name: 'Add item' }))
    fireEvent.change(editor().getAllByLabelText(/^Label/)[1], { target: { value: 'Quote' } })

    fireEvent.click(editor().getAllByRole('button', { name: 'Add field' })[1])
    fireEvent.click(editor().getByText('Text', { selector: 'button > strong' }))
    fireEvent.change(editor().getByLabelText(/Field Label/), { target: { value: 'Quote text' } })
    await waitFor(() => expect(editor().getByLabelText<HTMLInputElement>(/Field Name/).value).toBe('quote_text'))
    save()
    save()

    await waitFor(() => expect(latestValues.fields?.[0].options.layouts).toHaveLength(2))

    const [hero, quote] = latestValues.fields[0].options.layouts
    expect(hero).toMatchObject({ id: 'lay_hero', name: 'hero', fields: [{ id: 'fld_heading' }] })
    expect(quote.name).toBe('quote')
    expect(quote.id).toMatch(/^lay_[0-9a-z]{8}$/)
  })

  it('keeps schemas without IDs working, giving a field one when it is edited', async () => {
    let latestValues: Record<string, any> = {}

    render(
      <Form
        schema={schema}
        values={{
          fields: [
            { type: 'text', name: 'FirstName', label: 'First name' },
            { type: 'text', name: 'utm_source', label: 'Source' },
          ],
        }}
        onValuesChange={(values) => (latestValues = values)}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'First name (FirstName)' }))
    fireEvent.change(editor().getByLabelText(/Field Label/), { target: { value: 'Given name' } })
    save()

    // The imported name stays rather than following the new label
    await waitFor(() => expect(latestValues.fields?.[0]).toMatchObject({ name: 'FirstName', label: 'Given name' }))
    expect(latestValues.fields[0].id).toMatch(/^fld_[0-9a-z]{8}$/)
    expect(latestValues.fields[1]).not.toHaveProperty('id')
  })

  it('keeps the button that opened an editor, so the browser can return focus to it', () => {
    render(<Form schema={schema} values={{ fields: [{ type: 'text', name: 'title', label: 'Title' }] }} />)

    const edit = screen.getByRole('button', { name: 'Title (title)' })
    fireEvent.click(edit)
    fireEvent.click(editor().getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Title (title)' })).toBe(edit)

    fireEvent.click(edit)
    save()
    expect(screen.getByRole('button', { name: 'Title (title)' })).toBe(edit)
  })

  it('shows nested fields their own messages when a save is blocked', async () => {
    const ref = createRef<FormHandle>()
    let latestValues: Record<string, any> = {}

    render(<Form ref={ref} schema={schema} onValuesChange={(values) => (latestValues = values)} />)
    act(() => {
      ref.current!.validate()
    })

    // An editor opened after the form validated starts without messages
    fireEvent.click(createButton(screen, 'Boolean (True / False)'))
    fireEvent.change(editor().getByLabelText(/Field Label/), { target: { value: 'Agree' } })
    expect(editor().queryAllByText('This field is required.')).toHaveLength(0)

    // The message is required, and sits inside the options group
    save()
    await waitFor(() => expect(editor().getByText('This field is required.')).toBeTruthy())
    expect(latestValues.fields).toBeUndefined()

    fireEvent.change(editor().getByLabelText(/^Message/), { target: { value: 'I agree' } })
    save()
    await waitFor(() =>
      expect(latestValues.fields?.[0]).toMatchObject({ name: 'agree', options: { message: 'I agree' } }),
    )
  })

  it('keeps the keys its editor does not show when a field is edited', async () => {
    let latestValues: Record<string, any> = {}
    const reference = { id: 'fld_ref', type: 'text', name: 'ref', label: 'Ref', readonly: true, defaultValue: 'REF-1' }

    render(
      <Form schema={schema} values={{ fields: [reference] }} onValuesChange={(values) => (latestValues = values)} />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Ref (ref)' }))
    fireEvent.change(editor().getByLabelText(/Field Label/), { target: { value: 'Reference' } })
    save()

    await waitFor(() => expect(latestValues.fields?.[0]).toEqual({ ...reference, label: 'Reference' }))
  })

  it("keeps a choice's nested choices when another choice is added", async () => {
    let latestValues: Record<string, any> = {}
    const grey = { value: 'grey', label: 'Grey', choices: [{ value: 'black', label: 'Black' }] }

    render(
      <Form
        schema={schema}
        values={{
          fields: [{ id: 'fld_colour', type: 'select', name: 'colour', label: 'Colour', options: { choices: [grey] } }],
        }}
        onValuesChange={(values) => (latestValues = values)}
      />,
    )

    // Adding a choice rebuilds every choice from the choices' fields
    fireEvent.click(screen.getByRole('button', { name: 'Colour (colour)' }))
    fireEvent.click(editor().getByRole('button', { name: 'Add item' }))
    fireEvent.change(editor().getAllByLabelText(/^Value/)[1], { target: { value: 'red' } })
    save()

    await waitFor(() => expect(latestValues.fields?.[0].options.choices).toEqual([grey, { value: 'red' }]))
  })

  it('saves a new matrix with the limits its editor shows, before it has fields', async () => {
    let latestValues: Record<string, any> = {}

    render(<Form schema={schema} onValuesChange={(values) => (latestValues = values)} />)

    fireEvent.click(createButton(screen, 'Matrix'))
    fireEvent.change(editor().getByLabelText(/Field Label/), { target: { value: 'Grid' } })
    await waitFor(() => expect(editor().getByLabelText<HTMLInputElement>(/Field Name/).value).toBe('grid'))
    save()

    await waitFor(() => expect(latestValues.fields).toHaveLength(1))
    expect(latestValues.fields[0].options).toEqual({ minimumRows: 1, minimumColumns: 1, maximumColumns: 1 })
  })

  it('lists the fields conditions can reach, and keeps conditions as they were written unless edited', async () => {
    let latestValues: Record<string, any> = {}
    const kind = {
      type: 'select',
      name: 'kind',
      label: 'Kind',
      options: { choices: [{ value: 'link', label: 'Link' }] },
    }
    const address = {
      type: 'group',
      name: 'address',
      label: 'Address',
      options: { fields: [{ type: 'text', name: 'town', label: 'Town' }] },
    }
    // A flat list of rules, as type files hold them
    const url = {
      type: 'text',
      name: 'url',
      label: 'URL',
      conditions: [{ field: 'kind', operator: 'equals', value: 'link' }],
    }

    render(
      <Form
        schema={schema}
        values={{ fields: [kind, address, url] }}
        onValuesChange={(values) => (latestValues = values)}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'URL (url)' }))
    const field = editor().getByRole<HTMLSelectElement>('combobox', { name: 'Field for rule 1 of group 1' })
    expect([...field.options].map((option) => option.textContent)).toEqual(['Select…', 'Kind', 'Address › Town'])
    expect(field.value).toBe('kind')
    const value = editor().getByRole<HTMLSelectElement>('combobox', { name: 'Value for rule 1 of group 1' })
    expect(value.selectedOptions[0].textContent).toBe('Link')

    save()
    await waitFor(() => expect(latestValues.fields?.[2]).toMatchObject({ label: 'URL' }))
    expect(latestValues.fields[2].conditions).toEqual(url.conditions)

    // An edit saves them as groups
    fireEvent.click(screen.getByRole('button', { name: 'URL (url)' }))
    fireEvent.click(editor().getByRole('button', { name: 'Or: add a group' }))
    fireEvent.change(editor().getByRole('combobox', { name: 'Field for rule 1 of group 2' }), {
      target: { value: 'address.town' },
    })
    fireEvent.change(editor().getByRole('combobox', { name: 'Operator for rule 1 of group 2' }), {
      target: { value: 'notEmpty' },
    })
    save()
    await waitFor(() =>
      expect(latestValues.fields[2].conditions).toEqual([
        { rules: [url.conditions[0]] },
        { rules: [{ field: 'address.town', operator: 'notEmpty' }] },
      ]),
    )

    // A field inside the group reaches the fields beside it, then those around the group
    fireEvent.click(screen.getByRole('button', { name: 'Address (address)' }))
    fireEvent.click(editor().getByRole('button', { name: 'Town (town)' }))
    fireEvent.click(editor().getByRole('button', { name: 'Add a rule' }))
    const inner = editor().getByRole<HTMLSelectElement>('combobox', { name: 'Field for rule 1 of group 1' })
    expect([...inner.options].map((option) => option.textContent)).toEqual(['Select…', 'Kind', 'URL'])
  })

  it("keeps a new field's edits while the page around it re-renders", () => {
    // The schema is written inline, so each render passes the form a new one
    function Page() {
      const [, setRenders] = useState(0)
      return (
        <>
          <button type='button' onClick={() => setRenders((old) => old + 1)}>
            Re-render
          </button>
          <Form schema={[{ type: 'schemabuilder', name: 'fields', label: 'Fields' }]} />
        </>
      )
    }

    render(<Page />)

    fireEvent.click(createButton(screen, 'Text'))
    fireEvent.change(editor().getByLabelText(/Field Label/), { target: { value: 'Title' } })
    fireEvent.click(screen.getByRole('button', { name: 'Re-render' }))

    expect(editor().getByLabelText<HTMLInputElement>(/Field Label/).value).toBe('Title')
  })
})

describe('conditions interactions', () => {
  const fieldChoices = [
    { value: 'title', label: 'Title', example: 'Hello' },
    { value: 'spam', label: 'Spam', type: 'boolean' },
    { value: 'category', label: 'Category', choices: [{ value: 'news', label: 'News' }] },
  ]
  const schema: Array<FieldSchema> = [
    { type: 'conditions', name: 'conditions', label: 'Only if', options: { fieldChoices } },
  ]
  const control = (column: string, rule: number, group = 1) => {
    return screen.getByLabelText<HTMLSelectElement>(`${column} for rule ${rule} of group ${group}`)
  }

  it("shows saved rules, with values as text and a field that isn't listed as it is", () => {
    const conditions = [
      {
        rules: [
          { field: 'spam', operator: 'equals', value: 'false' },
          { field: 'spam', operator: 'equals', value: true },
          { field: 'gone', operator: 'startsWith', value: 'x' },
        ],
      },
    ]
    render(<Form schema={schema} values={{ conditions }} />)

    expect(control('Value', 1).selectedOptions[0].textContent).toBe('No')
    expect(control('Value', 2).selectedOptions[0].textContent).toBe('Yes')
    expect(control('Field', 3).value).toBe('gone')
    expect(screen.getByRole('alert').textContent).toBe('A valid choice required.')
    expect(screen.getByRole('group', { name: 'Only if' })).toBeTruthy()
    expect(screen.getByRole('group', { name: 'Group 1' })).toBeTruthy()
  })

  it("adds rules and groups, focusing the new rule's field, and removes them", async () => {
    let latestValues: Record<string, any> = {}
    render(<Form schema={schema} onValuesChange={(values) => (latestValues = values)} />)

    // No conditions is a value of its own, so there's no rule until one is added
    fireEvent.click(screen.getByRole('button', { name: 'Add a rule' }))
    expect(document.activeElement).toBe(control('Field', 1))
    expect(control('Operator', 1).disabled).toBe(true)
    expect(control('Value', 1).disabled).toBe(true)

    // Picking a field starts its operator at equals, with the field's example under its value
    fireEvent.change(control('Field', 1), { target: { value: 'title' } })
    expect(control('Operator', 1).value).toBe('equals')
    expect(control('Value', 1).disabled).toBe(false)
    expect(screen.getByText('e.g. Hello')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'And: add a rule after rule 1 of group 1' }))
    expect(document.activeElement).toBe(control('Field', 2))

    // Only the last rule can start another group
    expect(screen.getAllByRole('button', { name: 'Or: add a group' })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Or: add a group' }))
    expect(document.activeElement).toBe(control('Field', 1, 2))
    await waitFor(() =>
      expect(latestValues.conditions).toEqual([
        { rules: [{ field: 'title', operator: 'equals' }, {}] },
        { rules: [{}] },
      ]),
    )

    // Focus goes to the rule that took the removed one's place, and a group goes with its last rule
    fireEvent.click(screen.getByRole('button', { name: 'Remove rule 2 of group 1' }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Remove rule 1 of group 2' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove rule 1 of group 2' }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Remove rule 1 of group 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove rule 1 of group 1' }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add a rule' }))
    await waitFor(() => expect(latestValues.conditions).toEqual([]))
  })

  it('has no value to compare for empty and notEmpty', () => {
    render(
      <Form
        schema={schema}
        values={{ conditions: [{ rules: [{ field: 'title', operator: 'equals', value: 'x' }] }] }}
      />,
    )

    fireEvent.change(control('Operator', 1), { target: { value: 'notEmpty' } })
    expect(screen.queryByRole('textbox', { name: 'Value for rule 1 of group 1' })).toBeNull()
  })

  it("shows each control's messages under it, keyed by its path, once the form validates", async () => {
    const ref = createRef<FormHandle>()
    let latestMessages: Record<string, any> = {}
    render(
      <Form
        ref={ref}
        schema={schema}
        values={{ conditions: [{ rules: [{ field: 'title', operator: 'equals' }] }] }}
        onMessagesChange={(messages) => (latestMessages = messages)}
      />,
    )

    // An unfinished rule says what it's missing only once the form validates
    expect(screen.queryByRole('alert')).toBeNull()
    act(() => {
      expect(ref.current!.validate().isValid).toBe(false)
    })
    await waitFor(() => expect(latestMessages['conditions.0.rules.0.value']).toEqual(['This field is required.']))
    expect(control('Value', 1).getAttribute('aria-invalid')).toBe('true')
    expect(control('Value', 1).closest('.sorlo-field')!.querySelector('.sorlo-messages')!.textContent).toBe(
      'This field is required.',
    )

    // A server's report shows under the control it names, until the rule changes
    const report = {
      isValid: false,
      fields: {
        conditions: {
          isValid: false,
          messages: [],
          children: [
            {
              isValid: false,
              fields: {
                rules: {
                  isValid: false,
                  messages: [],
                  children: [{ isValid: false, fields: { value: { isValid: false, messages: ['Too long.'] } } }],
                },
              },
            },
          ],
        },
      },
    }
    act(() => ref.current!.applyReport(report))
    expect(screen.getByRole('alert').textContent).toBe('Too long.')

    fireEvent.change(control('Value', 1), { target: { value: 'Hello' } })
    expect(screen.queryByRole('alert')).toBeNull()
    await waitFor(() => expect(latestMessages['conditions.0.rules.0.value']).toEqual([]))
  })

  it.each(['readonly', 'disabled'] as const)('keeps its buttons visible but disabled when %s', (state) => {
    render(
      <Form
        schema={[{ ...schema[0], [state]: true }]}
        values={{ conditions: [{ rules: [{ field: 'title', operator: 'equals', value: 'x' }] }] }}
      />,
    )

    const buttons = screen.getAllByRole<HTMLButtonElement>('button')
    expect(buttons.map((button) => button.textContent)).toEqual(['And', 'Or', '×'])
    for (const button of buttons) expect(button.disabled).toBe(true)
    expect(control('Field', 1).disabled).toBe(true)
  })
})

describe('read-only and disabled fields', () => {
  const text = (name: string): FieldSchema => ({ type: 'text', name, label: name })

  // A container of every kind inside a group, each holding fields at least two levels down
  const page = (state: 'readonly' | 'disabled'): Array<FieldSchema> => [
    {
      type: 'group',
      name: 'page',
      label: 'Page',
      [state]: true,
      options: {
        fields: [
          text('title'),
          { type: 'group', name: 'seo', label: 'SEO', options: { fields: [text('description')] } },
          {
            type: 'repeater',
            name: 'links',
            label: 'Links',
            options: { fields: [{ type: 'group', name: 'link', label: 'Link', options: { fields: [text('url')] } }] },
          },
          {
            type: 'matrix',
            name: 'grid',
            label: 'Grid',
            options: { fields: [text('cell')], minimumColumns: 1, maximumColumns: 3 },
          },
          {
            type: 'flexible',
            name: 'blocks',
            label: 'Blocks',
            options: {
              layouts: [
                {
                  name: 'quote',
                  label: 'Quote',
                  fields: [text('quote'), { type: 'boolean', name: 'wide', label: 'Wide' }],
                },
              ],
            },
          },
          { type: 'schemabuilder', name: 'fields', label: 'Fields' },
        ],
      },
    },
  ]

  const values = {
    page: {
      title: 'Home',
      seo: { description: 'Welcome' },
      links: [{ link: { url: '/' } }, { link: { url: '/about' } }],
      grid: [[{ cell: 'a' }, { cell: 'b' }]],
      blocks: [
        { _layout: 'quote', quote: 'Hi', wide: false },
        { _layout: 'quote', quote: 'Bye', wide: true },
      ],
      fields: [text('first'), text('second')],
    },
  }

  it.each(['readonly', 'disabled'] as const)('passes %s to every field inside a container', (state) => {
    render(<Form schema={page(state)} values={values} />)

    const textboxes = screen.getAllByRole<HTMLInputElement>('textbox')
    expect(textboxes.map((input) => input.value)).toEqual(['Home', 'Welcome', '/', '/about', 'a', 'b', 'Hi', 'Bye'])
    for (const input of textboxes) expect(input[state === 'readonly' ? 'readOnly' : 'disabled']).toBe(true)

    // Checkboxes have no read-only state, so they show as disabled for both
    for (const checkbox of screen.getAllByRole<HTMLInputElement>('checkbox')) expect(checkbox.disabled).toBe(true)
  })

  it.each(['readonly', 'disabled'] as const)("disables a %s container's buttons", (state) => {
    render(<Form schema={page(state)} values={values} />)

    // Including the buttons in the schema builder's closed editors, each by its name
    const buttons = screen.getAllByRole<HTMLButtonElement>('button', { hidden: true })
    const name = (button: HTMLButtonElement) => button.getAttribute('aria-label') ?? button.textContent
    expect(buttons.map(name)).toEqual(
      expect.arrayContaining([
        ...['Add item', 'Move item 1 up', 'Move item 2 down', 'Remove item 1'],
        ...['Add row', 'Remove row 1', 'Add column', 'Remove column 1'],
        ...['Add Quote', 'Move block 2 up', 'Move block 1 down', 'Remove block 1'],
        ...['first (first)', 'Move second up', 'Delete first', 'Add field', 'Save'],
      ]),
    )

    // Only the editors' Cancel and Close stay enabled, and the items' headers, which show and hide their fields, as
    // they change nothing
    const enabled = buttons.filter((button) => !button.disabled && !button.hasAttribute('aria-expanded')).map(name)
    expect(new Set(enabled)).toEqual(new Set(['Cancel', 'Close']))
  })

  it('keeps a read-only boolean from changing', () => {
    let latestValues: Record<string, any> = {}

    render(
      <Form
        schema={[{ type: 'boolean', name: 'agree', label: 'Agree', readonly: true }]}
        values={{ agree: true }}
        onValuesChange={(values) => (latestValues = values)}
      />,
    )

    const checkbox = screen.getByRole<HTMLInputElement>('checkbox')
    expect(checkbox.disabled).toBe(true)

    // A click, unlike fireEvent's dispatched event, does nothing on a disabled control, as in a browser
    act(() => checkbox.click())
    expect(latestValues.agree).toBeUndefined()
  })
})
