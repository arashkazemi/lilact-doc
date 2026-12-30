# Changes

## 0.3.1

- An example needs no imports for the hooks and for what your package exports, and the inside of a component is enough, like `const [n, set] = useState(0); return <b>{n}</b>`. Many READMEs are written like this.
- The names with `#` in the `imports` of a `package.json` work in the examples.
- An error in a component tells its line too. A library that is missing is told by its name.
- The components of a package that is made for React are always given React's elements, so an example without an import of `react` works too.
- Some libraries that need React as soon as they are loaded failed now and then.
- `export default memo(forwardRef(Button))` is documented as the component `Button`.
- A long address doesn't make a page wider than a phone.
- `--check` doesn't call an import wrong anymore, if its name is exported but isn't in the documentation.
- The installation is 4 MB smaller. The needed part of KaTeX is inside lilact-doc now, instead of the whole package. Formulas work as before.

## 0.3.0

- **An assistant**, while you are editing. It works with OpenRouter, or with any other address that understands the same requests, also on your own computer. It reads the pages and the code, tries its examples, and proposes texts at their places in the page. You accept, edit or refuse each of them. It runs only in the page: closing it ends everything, and the server never sees the key.
- **What isn't described or is wrong** is in a list in the editor, and `npx lilact-doc --check` shows it in the command line. It fails if something is wrong.
- While the site can be edited, you go from page to page without loading them again.
- `checkDoc`, and `createTools`, `runAssistant` and `applyProposal` of `lilact-doc/assistant`, for other programs.
- Safer: while the site can be edited, the live examples run in closed frames, the scripts in the Markdown files don't run, and other sites can't show the pages in a frame or load the files of the project.

## 0.2.0

- **An editor.** `npx lilact-doc --edit` opens the site for writing. The pages and the comments of the code are edited in the finished page, and are saved into their files.
- With the option `editor`, the published site can be edited too, also without a connection.
- The editor is a component for other programs: `DocEditor` and `DocView` of `lilact-doc/editor`. `createIndex` gives the pages, their sections and the entries as data.
- On small screens, the menu has the sections of the current page.
- Fixed: a long menu couldn't be scrolled to its end on phones, a list inside a task had the wrong place, HTML in a code that isn't finished could stop the site from being made, and so could a link with a single `%`.

## 0.1.1

- The live examples have an address of their own, so a router works in them.
- A library in `libraries` can also take the place of Lilact, or of the package that is documented. Then they aren't copied twice.
- The components are recognized in more of the packages that only have their types, like `React.ForwardRefExoticComponent`.

## 0.1.0

The first version. It reads the code and the Markdown files of a project, and writes a site for them.
