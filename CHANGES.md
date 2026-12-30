# Changes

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
