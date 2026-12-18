# @sorlo/forms

## 0.3.0

### Minor Changes

- 94acf9b: Sorlo Forms uses i18next 27, so a site that also uses i18next 27, as the Sorlo CMS's rich text and Markdown fields do, bundles one copy rather than two. Sorlo Forms still keeps its own instance, so a host's instance and its settings are untouched.

## 0.2.0

### Minor Changes

- e77ab70: A theme can give buttons a shadow with the new `--sorlo-button-shadow` token, which is none in both built-in themes, so they look as they did. Quiet buttons never have one.
- 895c236: The schema builder lists its fields as compact rows at the width each takes in the form, with their type and badges, and a single Add field button opens a picker of the field types with a search and category filters. Repeaters and flexible fields show each item as a card that collapses to its header, with move and remove buttons that show on hover, and a flexible field with several layouts adds blocks from one Add block button. A horizontal repeater lays its cards side by side in a row that scrolls, with Add item held at its right edge, rather than as a table. A matrix sits in a card, with Add column to its right, or under it in a narrow space, and Add row below. Its rows and columns move with arrows beside their numbers, and its field labels show in its first row only, while screen readers still read them in every row. Dialogs have an icon close button, and the field editor keeps Cancel and Save in its footer. New theme tokens: `--sorlo-item-*`, `--sorlo-add-*`, `--sorlo-icon-button-*`, `--sorlo-badge-*`, `--sorlo-button-quiet-*` and `--sorlo-code-font-family`. The `ui.moveUp`, `ui.moveDown` and `ui.delete` strings gave way to named ones, such as `ui.moveItemUp`, and `ui.removeRow` and `ui.removeColumn` take the row's or column's number.
- e77ab70: A flexible field takes an `addLabel` option, set in code, which its add button says in place of Add block, or Add and the layout's label when it has one layout, such as Add action for a list of actions.

## 0.1.1

### Patch Changes

- 58f765d: The first release published from CI, with provenance. Nothing else changes: the JavaScript and CSS match 0.1.0, and the type declarations export the same names.
