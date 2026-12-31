# Changes

## 0.3.4

- **Formulas can be filled in without LaTeX.** A fraction, a root, a sum and the other parts have fields with their names, and a matrix is a small table with buttons for its rows, columns and brackets. What is empty is a box in the result, and every part of the result can be pressed to change it.
- The buttons beside a block were too low for the headings, in all browsers, and not in the middle for notes, codes and formulas. A line has them now too.

**Saving is stronger.** All of this was found by letting random persons write, undo, move, paste and change the page while answers got lost, the server ended and the files were changed by others:

- If you opened a second comment of a file while the first was still being saved, the first could be put back as it was. This was also the case if the file was changed somewhere else at that moment. Every text is now saved with the one that it was written on, and the two are joined.
- A click on another text could be without an effect while the last one was being saved.
- After a lost answer, it is sent again by itself. Before, "Kept here until the server is back" stayed until you wrote something, and "Kept in this browser" could stay after everything was saved.
- What was sent before an answer was lost is also known after the page is opened again. Before, your own text could then be shown as a conflict.
- A page that is opened while the server is away is still a page of `--edit`. What you write in it is sent when the server is back.
- Undo takes back your changes, and not the ones that came from somewhere else in the meantime.

**Others**

- A heading without a text stopped the search of the whole site.
- A table that is inserted by `/` stopped the editor with an error.
- If the page isn't allowed to copy, like in some frames, the button beside a code selects the code instead.

## 0.3.3

**Please update if you use `--edit`, or the editor with a folder.**

- **A file could be removed by mistake.** If something was written and taken back while it was still being saved, the page asked for removing the file. For the code it was refused, and the page told *Not saved* forever, also after starting again. A Markdown page could really be removed. Now a file is only removed if you remove its page. A browser where this has happened goes on by itself.
- **The changes of two projects are kept apart.** What waited in the browser for one project was sent to the next one that was opened at the same address, like `http://localhost:4400`.
- If a file can't be written, the other ones don't wait for it anymore. The status tells which one it is and why, and its change can be forgotten.
- If the answers of the server are lost more than once, no false *Changed at two places* comes from it.
- Moving a page removes the older file only if the new one is written.

## 0.3.2

- **Moving blocks loses nothing anymore.** If a line of `---` came to the beginning of a page, like after moving the first heading of a README, all until the next `---` was taken for the properties of the page and disappeared. Two lists or two codes that come beside each other also stay two.
- **Much more help for formulas.** Signs are found by their meaning, like "less or equal". Tab goes to the next empty place, brackets close by themselves, matrices get rows and columns by a button, mistakes are told in plain words and can often be corrected by a button, and there are whole formulas to begin with. Formulas of LaTeX papers can be pasted.
- **Saving needs a token** that only the command line shows, with `--edit`. The address that it shows has it already. A new one can be printed from the page.
- The first page is shown as the README is. The name of the project isn't added as a title anymore, so write it there, like `# My project`.
- The live examples didn't run in Safari since 0.3.0.
- "required" is only shown for a parameter if the code or its comment tells its type, as otherwise nobody knows it.
- A function with a second name, like `export const createElement = createComponent`, takes the descriptions of its parameters from the first one. Names like `aria-label` can be described, and a description can come after a tag that is alone, like `@class`.
- The drawn signs were missing in the list that comes after `\`.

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
