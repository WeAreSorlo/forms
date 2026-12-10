# Sorlo Forms

An advanced, schema-driven form builder library for React. Forms are described as plain data, rendered from a set of pluggable inputs, and can include infinitely repeatable and nestable groups of fields. A built-in schema builder input lets end users construct form schemas from a UI — including the options of each field, which are themselves rendered as a Sorlo form.

## Installing

```sh
npm install @sorlo/forms
```

React 19 and `react-dom` are peer dependencies, so a project that doesn't have them yet installs them too:

```sh
npm install @sorlo/forms react react-dom
```

Then import the styles once, for example in the app's entry file:

```ts
import '@sorlo/forms/styles/layout.css'
import '@sorlo/forms/styles/base.css'
import '@sorlo/forms/styles/themes/default.css'
```

The theme applies to forms with its class, `sorlo-theme-default`, as in the example below. [Styling and theming](#styling-and-theming) explains the three files and their SCSS versions.

## Usage

```tsx
import Form, { FormHandle, ValidationReport } from '@sorlo/forms'
import { useRef, useState } from 'react'

const schema = [
  { type: 'text', name: 'first_name', label: 'First name', required: true, width: 50 },
  { type: 'text', name: 'last_name', label: 'Last name', required: true, width: 50 },
  { type: 'email', name: 'email', label: 'Your email', required: true },
  {
    type: 'repeater',
    name: 'pets',
    label: 'Pets',
    options: {
      minimum: 1,
      fields: [{ type: 'text', name: 'petname', label: 'Pet name', required: true }],
    },
  },
]

export default function Example() {
  const formRef = useRef<FormHandle>(null)
  const [values, setValues] = useState<Record<string, any>>({})

  const onSubmit = () => {
    const report: ValidationReport = formRef.current!.validate()
    if (report.isValid) {
      // send values somewhere
    }
  }

  return (
    <>
      <Form ref={formRef} className='sorlo-theme-default' schema={schema} values={values} onValuesChange={setValues} />
      <button onClick={onSubmit}>Submit</button>
    </>
  )
}
```

`values`, `messages` and `validity` props are optional; the form manages them internally and reports changes through `onValuesChange`, `onMessagesChange` and `onValidityChange`. Passing a prop makes that piece controlled.

## Field schema

Every field supports `name` (required), `id`, `label`, `required`, `instructions`, `defaultValue`, `readonly`, `disabled`, `width` (percentage), `options`, and `conditions`/`conditionsMode` for conditional logic. The `type` selects the input, and `options` carries input-specific settings:

| Type            | Options                                                                     |
| --------------- | --------------------------------------------------------------------------- |
| `text`          | `placeholder`, `minLength`, `maxLength`                                      |
| `textarea`      | `placeholder`, `rows`, `minLength`, `maxLength`                              |
| `password`      | `placeholder`, `minLength`, `maxLength` — formatting masks the value         |
| `number`        | `placeholder`, `min`, `max`                                                  |
| `range`         | `min`, `max`, `step`                                                         |
| `email`         | `placeholder`, `multiple`, `minLength`, `maxLength`                          |
| `url`           | `placeholder` — http(s) addresses only                                       |
| `tel`           | `placeholder` — loose phone number validation                                |
| `identifier`    | `source`, `format` (`kebab`, `snake`, `camel`, `pascal`, `mixed`), `unicode` |
| `date`          | `min`, `max` — value is an ISO date, e.g. `2026-01-15`                       |
| `time`          | `min`, `max` — value is a 24 hour time, e.g. `13:30`                         |
| `datetime`      | `min`, `max` — value is a local ISO datetime, e.g. `2026-01-15T13:30`        |
| `color`         | none — value is a hex color, e.g. `#ff0000`                                  |
| `hidden`        | `value` — carried into the form's values without any visible UI              |
| `boolean`       | `message` (the checkbox label)                                               |
| `select`        | `choices` (`{ value, label }` items), `placeholder`, `multiple`              |
| `radio`         | `choices` — single choice without a dropdown                                 |
| `checkbox`      | `choices` — multiple choice, value is an array                               |
| `conditions`    | `fieldChoices` — the paths rules test; value is `[{ rules: [...] }]`         |
| `group`         | `fields` (nested field schemas)                                              |
| `repeater`      | `fields`, `minimum`, `maximum`, `direction` (`y` vertical / `x` horizontal)  |
| `matrix`        | `fields`, `minimumRows`, `maximumRows`, `minimumColumns`, `maximumColumns`   |
| `flexible`      | `layouts` (`{ name, label, fields }`) — value is `[{ _layout, ...fields }]`  |
| `content`       | `content` — a read only block with no value, for headings and instructions   |
| `schemabuilder` | none — its value is an array of field schemas                                |

Groups nest their values under the group's name, repeaters produce an array of objects, matrices an array of rows of objects, and flexible content an array of blocks. All four can be nested inside each other without limit.

The schema builder gives every field it creates an `id`, e.g. `fld_k3x9q2mz`, that never changes when the field is edited, renamed or moved, so a schema diff can tell a rename from a removal plus an addition. Flexible layouts get one the same way, e.g. `lay_k3x9q2mz`. Values stay keyed by `name`, blocks keep naming their layout in `_layout`, and schemas without IDs keep working; editing such a field in the builder gives it and its layouts IDs. A field's name follows its label until edited, and is a `mixed` identifier, since names are the segments of paths like `address.town` and can't hold dots or spaces.

A `flexible` block is a layout's field values plus `_layout`, the name of the layout it uses, e.g. `[{ _layout: 'hero', title: 'Welcome' }]`, so `_layout` can't be a field name inside a layout. Its messages are keyed like a repeater's, e.g. `blocks.0.title`, and `pickValues` drops blocks whose layout no longer exists.

A `conditions` field edits the value conditional logic takes, groups of rules where any group matches when all of its rules do, e.g. `[{ rules: [{ field: 'country', operator: 'equals', value: 'UK' }] }]`. Its `fieldChoices` lists what rules can test, each `{ value, label, type, choices, example }`: `value` is a dotted path, `type` (`text`, `number`, `date` or `boolean`) picks the operators and the value's control, `choices` (`{ value, label }` items) make the value a select, and `example` shows under the value, e.g. `example.com` as "e.g. example.com". A rule needs a field, an operator that suits it and, except for `empty` and `notEmpty`, a value, and its messages are keyed like `conditions.0.rules.1.value`. A saved rule on a field that isn't listed shows as it is, with a message. Without `fieldChoices`, a rule's field is a dotted path typed in, with all nine operators. Values compare as text, so a boolean's `'false'` shows as No.

An `identifier` with a `source`, e.g. `title`, follows that field, found the same way as a condition's `field`, while it is empty or still holds the value it generated. A typed or loaded value never changes by itself. Clearing it picks the source back up when the field loses focus, which is also when an invalid value is tidied into its format. `kebab` (the default) is the URL style and may start with a digit, while `snake`, `camel` and `pascal` are code styles and must start with a letter. `mixed` accepts any of the code styles, or a mix such as `utm_source__c`, and generates snake case. Latin accents are always removed, and letters from other scripts are dropped unless `unicode` is set, e.g. `東京-タワー`.

## Validation

Inputs validate on change. Calling `validate()` on the form ref validates everything at once — untouched fields included — displays the messages, and returns a `ValidationReport` with a nested breakdown per field. The same walk is available as a pure function, useful on a server:

```ts
import { inputs, validateValues } from '@sorlo/forms'

const report = validateValues(schema, values, inputs)
```

Container fields aggregate: a group, repeater or matrix is marked invalid while any nested field is invalid, and repeaters/matrices also validate their own item, row and column bounds. A container that fails its own check, such as a repeater over its `maximum` or a flexible field with an unknown layout, reports only that and leaves its items unchecked, so a long list makes one message rather than one per item. `validate()` still shows the messages of the items on the page.

To save values that aren't finished, such as a draft or one step of a long form, pass `{ allowIncomplete: true }` to `validate()`, `validateValues` or `validateServerValues`. It leaves out the checks an unfinished value fails, in nested fields too: `required`, and the `minLength`, `minimum`, `minimumRows` and `minimumColumns` options. Formats, maximums and ranges such as a number's `min` still apply, and `validate()` still shows every field's messages. Each input is given its schema with those cleared, so a custom input that uses the same names needs no changes.

Validation messages can be overridden per field through `options.messages`, keyed by the built in message names (`required`, `invalid`, `minLength`, `min`, `email`, and so on), with `{{min}}`-style parameters interpolated:

```ts
{
  type: 'email',
  name: 'email',
  required: true,
  options: { messages: { required: 'Please enter your work email' } },
}
```

The form's `messages` and `validity` maps are keyed by path, so nested fields report alongside top-level ones — `address.town`, `pets.0.petname`, `grid.0.1.amount` — which makes error summaries a simple iteration. Entries are removed when a field unmounts, for example when a repeater row is deleted. A custom container input can join in by consuming `FieldReportContext` and providing a wrapped report to its children that prefixes their position, exactly as the matrix does for its cells; the schema builder instead provides `undefined` to keep its temporary editor state out of the maps.

## Conditional logic

Any field can declare `conditions` — rules that must match for it to be shown. Hidden fields keep their values but are skipped by rendering, validation and `pickValues`, on the client and the server alike:

```ts
{
  type: 'repeater',
  name: 'pets',
  conditions: [{ field: 'has_pets', operator: 'equals', value: true }],
  conditionsMode: 'all', // or 'any'
  options: { ... },
}
```

For and/or logic, conditions can be grouped: the field shows when **any** group has **all** of its rules matching. Groups are written as nested arrays, `{ rules }` objects (which is what the schema builder produces), or bare rules acting as a group of one:

```ts
// (country equals 'UK' AND age greaterThan 18) OR (role equals 'admin')
conditions: [
  [
    { field: 'country', operator: 'equals', value: 'UK' },
    { field: 'age', operator: 'greaterThan', value: 18 },
  ],
  [{ field: 'role', operator: 'equals', value: 'admin' }],
]
```

Operators: `equals`, `notEquals`, `contains`, `notContains`, `startsWith`, `greaterThan`, `lessThan`, `empty`, `notEmpty`. Equality compares loosely (`'18'` matches `18`), since values written in the schema builder are strings. `greaterThan` and `lessThan` order numbers, and also ISO dates, date-times and times such as `2026-01-15`, `2026-01-15T13:30` and `13:30`, which compare as text, so a date-time falls after the start of its day. Fields are compared by their validated values, with schema defaults applied, so a checkbox posted as `'on'` matches `true` and an untouched one matches `false`, on the client and the server alike.

A condition's `field` is a dotted path resolved against the nearest value scope first, then outwards to the form's root — so inside a repeater item, `species` finds the sibling field in the same item, while `address.town` falls through to the root values, and `pets.0.petname` works from the root. The closest scope wins when names collide. The schema builder edits every field's conditions under "Conditional logic", with the `conditions` input listing what they can reach: the fields beside it, the fields in groups beside it as `address.town`, and the fields of each level around it. Conditions written in any of the shapes above show as groups, and stay as written unless they're edited.

## TypeScript

`Form`, `validateValues`, `validateServerValues` and `pickValues` accept a values type parameter, so a form whose shape you know gets typed values in and out:

```tsx
interface Profile {
  first_name: string
  pets: Array<{ petname: string }>
}

<Form<Profile> schema={schema} onValuesChange={(values) => values.pets} />
```

Deliberately, there is no compile time typing of individual field paths: schemas are runtime data — often built at runtime by the schema builder itself — so the type system cannot know what fields exist. The generics type the container, not the schema.

When a schema is known ahead of time, `schemaToTypeScript` writes that type for you, ready to save in a `.d.ts` file. For the schema in [Usage](#usage):

```ts
import { inputs, schemaToTypeScript } from '@sorlo/forms'

schemaToTypeScript(schema, inputs, { name: 'profile' })
// export type Profile = {
//   first_name: string
//   last_name: string
//   email: string
//   pets?: Array<{
//     petname: string
//   }>
// }
```

Required fields become required properties, while optional fields and fields that conditions can hide become optional. The name is written in Pascal case, flexible blocks become a union you can narrow by checking `_layout`, and fields whose input has no `typeValue` (see [Custom inputs](#custom-inputs)) are typed as `unknown`.

## Server side validation

The same schema validates a request body on a server. `pickValues` reduces the posted values to only the fields the schema defines, nested fields included. It keeps each value as its input's `validateValue` returns it, the way a form does, so a posted `'5'` for a number becomes `5`, and it forces hidden fields back to their fixed values. `validateServerValues` returns the same `ValidationReport` shape as the client:

```ts
import { inputs, pickValues, validateServerValues } from '@sorlo/forms'

app.post('/submit', async (request, response) => {
  const values = pickValues(schema, request.body, inputs)
  const report = await validateServerValues(schema, values, inputs)

  if (!report.isValid) {
    return response.status(422).json(report)
  }

  // The values are validated and contain only schema defined fields
})
```

An input's `validateValue` is the shared source of truth, and the optional `validateClientValue` and `validateServerValue` take priority in their own environment — the client resolves `validateClientValue ?? validateValue` and the server resolves `validateServerValue ?? validateValue`, so a client only validator can never weaken the server's checks. Server validators may be asynchronous (for example a database uniqueness check), which is why `validateServerValues` returns a promise; the synchronous `validateValues` accepts an `{ environment }` option for fully synchronous setups and throws if a validator returns a promise.

On a public endpoint, cap the body's size and the number of items in lists that have no `maximum`, since `pickValues` and `validateServerValues` walk every item that's posted.

## Custom inputs

An input is a module implementing the `Input` interface: a default React component plus optional metadata (`name`, `description`, `category`), `validateValue` (with optional `validateClientValue`/`validateServerValue` overrides), `pickValue`, `formatValue`, `renderValue`, `coreFields`/`optionFields` describing how the schema builder should configure it, and `prepareSchema`, which finishes a field's schema when the builder saves it, as the flexible input does to give new layouts their IDs. The component reads everything it needs from `useFieldContext()`:

```tsx
import { useFieldContext, validationSuccess } from '@sorlo/forms'

export const name = () => 'Shout'
export const validateValue = (value: any) => validationSuccess(value)

export default function Component() {
  const { id, value = '', handleValidation } = useFieldContext()
  return <input id={id} value={value} onChange={(e) => handleValidation(validateValue(e.target.value.toUpperCase()))} />
}
```

Register it per form: `<Form inputs={{ shout: shoutModule }} ... />`. Custom types are then available to schemas and appear in the schema builder.

A custom input that nests other fields can also export `validateChildren(value, schema, validateFields)` — this is how `validateValues` and `validate()` walk into it, and it is exactly what the core group, repeater and matrix inputs do; nothing about containers is special-cased. It's called once the field's own `validateValue` passes. Return the results of `validateFields` without inspecting them, as they may be promises during server validation. The matching `pickValue(value, schema, pickFields)` lets a container recurse for `pickValues` in the same way.

For `schemaToTypeScript`, an input describes the type of its value, as `pickValues` keeps it, with `typeValue(schema, typeFields)`. It returns the type as a string, such as `'string'` or `'Array<"red" | "blue">'`, and may name a type you declare beside the generated one. An input without a value returns `undefined` and is left out, as the content input does. A container types its nested fields with `typeFields`, which returns an object type, so the core group's hook is `(schema, typeFields) => typeFields(schema.options?.fields || [])`.

## Styling and theming

Styles ship in three layers so the library is unstyled scaffolding by default, with themes as an opt-in:

```ts
import '@sorlo/forms/styles/layout.css' // scaffolding: layout and structure only
import '@sorlo/forms/styles/base.css' // the skin: maps --sorlo-* tokens onto class names
import '@sorlo/forms/styles/themes/default.css' // a theme: defines the tokens
```

Each file is also shipped as SCSS, at the same path ending in `.scss`, for projects that compile their own styles. With Sass's `pkg:` importer, give the extension, e.g. `@use 'pkg:@sorlo/forms/styles/base.scss'`, since both files match without it.

`layout.css` is structural (flex grids, widths, table layout) and leaves the browser's default styles intact, so an unthemed form looks like a native form that lays out correctly. `base.css` maps every `--sorlo-*` token onto the library's class names, with every rule scoped to an active theme — any class starting with `sorlo-theme-` — so importing it without a theme changes nothing at all; the token contract lives there. Themes define the tokens under their scoping class (`.sorlo-theme-default`, `.sorlo-theme-dark`), which you attach via the `className` prop or any ancestor element:

```tsx
<Form className='sorlo-theme-default' schema={schema} />
```

A custom theme is a copy of `themes/default.css` with a new class name (keeping the `sorlo-theme-` prefix so the skin activates) and different token values — no selectors, just tokens. Because themes are class-scoped, different forms on one page can use different themes, and single tokens can be overridden inline or in state scopes (for example `.sorlo-invalid` remaps `--sorlo-messages-color` to `--sorlo-color-error`).

Buttons have two variants beside the plain `sorlo-button`: add `sorlo-button--primary` for a form's or dialog's main action, and `sorlo-button--danger` for one that can't be undone. Their `--sorlo-button-primary-*` and `--sorlo-button-danger-*` tokens set their colours at rest and on hover. `--sorlo-color-accent` colours primary buttons in both built-in themes, and every form's checkboxes, radios and ranges through `accent-color`.

`--sorlo-button-shadow` gives buttons a shadow, none in the built-in themes, and quiet buttons never have one. Buttons also have `sorlo-button--quiet`, a fill with no edge, which lists use for their add buttons, with `--sorlo-button-quiet-*` tokens. The schema builder's fields, the items of repeaters and flexible fields, and a matrix's table are compact rows on `--sorlo-item-*` tokens: their edge, corners, padding and the gap between them. A flexible field's `addLabel` option, set in code, names its add button, such as Add action. A list's add button sits in a dashed area set by `--sorlo-add-*`, and the schema builder's Add field opens a picker of the field types, searched by name and description and filtered by each input's `category`, showing its `icon` when it has one. A row's actions are icon buttons, `--sorlo-icon-button-*`, which show their edge and shadow only while hovered, and where a pointer can hover they stay out of sight until their row is hovered or focused. Badges, such as a field's type, take `--sorlo-badge-*`, and field names show in `--sorlo-code-font-family`.

## i18n

Every string Sorlo Forms shows, validation messages included, comes from its own i18next instance, with the English translations in `src/translations`. It calls that instance directly rather than through react-i18next, so it sets no default instance, provider or defaults there. An app's own i18next and react-i18next setup stays as the app made it, inside forms too, where a custom input's `useTranslation()` gets the app's instance. A field's validation messages can be changed through `options.messages`, as [Validation](#validation) shows.

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) covers the development commands, the conventions and how releases work. Report security issues as [SECURITY.md](SECURITY.md) describes.
