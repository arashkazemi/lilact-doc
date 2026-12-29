# lilact-doc

Makes a documentation site from the code and the Markdown files of a project. It works without any configuration, for JavaScript, TypeScript, React and [Lilact](https://lilact.dev).

![A site in the dark and in the light theme, and the search on a phone](pictures/lilact-doc.png)

```bash
npx lilact-doc
```

That's all. It writes the site into the folder `site`, and you can put it on any server, like GitHub Pages.

- **Your code and your texts together.** It reads what your package exports, with its comments and types, and your `README.md` and `docs` folder.
- **Templates in JSX.** Every part of the page is a small component, and you can replace any of them. They are drawn while the site is made, so the pages need no framework.
- **Live examples.** The examples can run in the page, and the readers can change them there.
- **A good search**, also on phones. It understands small mistakes, and needs no server.
- **Formulas**, with KaTeX, and chemistry too.
- **Light and dark**, for phones and for paper, and it can be installed and read without a connection.
- **Fast.** The documentation of Lilact, with 105 names, is ready in 0.7 seconds. typedoc needs 4.5 seconds for it.

You can leave out what you don't need, and it won't be in your site.

## The first steps

Run it in the folder of your project:

```bash
npx lilact-doc --watch
```

It shows the site in a browser, and makes it again after every change of a file. When you like it, make the files with `npx lilact-doc`. To keep it in the project, install it and add a script to `package.json`:

```bash
npm install --save-dev lilact-doc
```

```json
{ "scripts": { "docs": "lilact-doc" } }
```

It finds these by itself:

| What | From where |
|---|---|
| The name, the version and the repository | `package.json`, or the folder and its `.git` |
| The first page | `README.md` |
| The other pages | the Markdown files in `docs`, `guide`, `pages`, `manual` or `tutorials`, and files like `CHANGES.md` |
| The code | what `package.json` gives to others: `exports`, `module`, `main` or `types`. If this is a file that is made, like `dist/index.js`, its source in `src` is used |
| The options | `lilact-doc.json`, if there is one. Otherwise, the ones of [typedoc](#coming-from-typedoc) |

A folder that has no code is fine too. All of its Markdown files become a site, so it is also good for notes and books.

## Writing pages

Every Markdown file in the folder `docs` is a page. The folders inside it are the groups in the menu, and an `index.md` tells about its folder.

```
docs/
  01-start.md
  02-themes.md
  guides/
    index.md
    testing.md
```

The numbers are for the order, and don't appear anywhere. The title is the first heading. You can also set these at the beginning of a page, and each one can be left out:

```md
---
title: The first steps
label: Start
description: How to install it, and how to draw a button.
order: 1
hidden: false
---
```

The `label` is for the menu, and the `description` for the search and for the search engines. A `hidden` page isn't in the menu, but it can have links to it.

### Markdown

It has all that GitHub has: tables, task lists, footnotes, ~~deleted text~~, HTML, and notes:

```md
> [!TIP]
> There are also NOTE, IMPORTANT, WARNING and CAUTION.
```

The code has colors, and can have a title: ```` ```jsx title="App.jsx" ````. The texts in Persian, Arabic and Hebrew go from right to left by themselves.

### Links

Use the same links that work on GitHub, like `[the button](../src/Button.tsx)` or `[themes](02-themes.md#colors)`. They lead to the right page of the site.

The names of your code are links wherever they are in `` `code` ``, and in the examples. For the other cases there are `{@link Button}`, `{@link Button the button}` and `[[Button]]`.

### Formulas

Write them in LaTeX, inside `$` or on their own lines inside `$$`:

```md
The area of a circle is $A = \pi r^2$, and

$$
\int_0^\infty e^{-x^2} dx = \frac{\sqrt{\pi}}{2}
$$

Water is made by $\ce{2H2 + O2 -> 2H2O}$.
```

The formulas are drawn while the site is made, so the readers get no script for them. `$5 or $10` stays as it is. A mistake in a formula is shown at its place. To draw them with something else than KaTeX, see [`drawMath`](#in-your-own-program).

### Live examples

Add `live` to a code, and it runs in the page:

````md
```tsx live
import { useState } from "react";
import { Button } from "my-package";

export default function App() {
  const [count, setCount] = useState(0);
  return <Button onPress={() => setCount(count + 1)}>Pressed {count} times</Button>;
}
```
````

The readers can change it, and see the result while they are typing. The state stays as it is. What is shown is the default export, or what is given to `render(<App/>)`, or simply the last value, like `<b>{1 + 2}</b>`.

- JSX and TypeScript work, and `react` and `lilact` can be imported.
- Your own package can be imported by its name. Its sources are put into the site, so it runs without being published or built.
- Other libraries should be in the [options](#options). They can come from a file or an address:

```json
{ "libraries": { "chart.js": "https://esm.sh/chart.js", "my-data": "docs/data.js" } }
```

- `live fixed` shows an example that can't be changed, and `live hide` shows only its result.

Each example has its own frame, so it can't disturb the page. They run with Lilact, which is about 70 KB and is loaded only in the pages that have an example. Browsers allow them only when the page comes from a server, and not when a file is opened from the disk.

## Writing about the code

Everything that your package exports is in the site, with its types and with what the comments tell. The comments are the usual ones of JSDoc and TSDoc, and their text is Markdown:

```tsx
/** What a {@link Button} takes. */
export interface ButtonProps {
	/** How it looks. */
	tone?: "plain" | "lilac";
	/** Called by a click, and by the keys that press a button. */
	onPress?(event: MouseEvent): void;
}

/**
 * A button that is easy to press.
 *
 * @example
 * <Button tone="lilac" onPress={save}>Save</Button>
 */
export function Button({ tone = "plain", ...props }: ButtonProps) { … }
```

It knows components, hooks, functions, classes, constants and types. The props of a component are listed with their types, their default values and what they are for, from the types or from the comments.

These tags are known: `@param`, `@returns`, `@example`, `@throws`, `@see`, `@default`, `@deprecated`, `@since`, `@remarks`, `@property`, `@typedef`, `@callback`, `@type`, `@template`, `@category`, `@module` and `@link`. What has `@internal`, `@private`, `@hidden` or `@ignore` is left out.

### Describing a module

There are two ways, and you can use both of them.

**In the file.** Write a big comment at its beginning, after the license if there is one:

```js
/*
	my-package. MIT License
*/

/**
 * Buttons start an action. Use a link for going to another page.
 *
 * ## Which tone to use
 *
 * Most of the buttons should be `plain`.
 */

import { useState } from "react";
```

**Beside the file.** The text of `Button.md` is added to the page of `Button.tsx`. It is a good place for long explanations, live examples and formulas.

## The style and the templates

Put your own ones in the folder `doc-theme`. There is nothing to configure or to register.

### Colors and fonts

The rules of `doc-theme/style.css` are added after the original ones. Most of the changes need only its variables:

```css
:root {
	--accent: light-dark(#0b6e4f, #6ee7b7);
	--text-font: Georgia, serif;
	--text-width: 760px;
}
```

`light-dark()` gives the color of the light theme, and then the one of the dark theme.

| Variables | For |
|---|---|
| `--accent`, `--accent-soft` | links, and what is selected |
| `--page`, `--panel` | the background of the page, and of the codes |
| `--strong`, `--text`, `--muted` | titles, texts, and what is less important |
| `--line`, `--line-strong` | borders |
| `--added`, `--removed`, `--warning` | what is added, wrong or deprecated |
| `--text-font`, `--title-font`, `--code-font` | the fonts |
| `--text-size`, `--text-width`, `--side-width`, `--radius` | the sizes |

An `icon.svg` in the same folder is used for the site. All the other files of the folder are copied into `assets`.

### Templates

Each part of the page is a JSX file. Copy the one that you want to change:

```bash
npx lilact-doc --eject Header
```

It is now in `doc-theme/Header.jsx`, and is used instead of the original one. These can be changed:

| Template | What it draws |
|---|---|
| `Page` | the whole page, around the text |
| `Header` | the bar at the top |
| `Sidebar` | the menu |
| `Contents` | the headings of the page, at its side |
| `Module` | the page of a file of the code |
| `Entry` | one thing that a module exports |
| `Signature`, `Members` | how it is called, and its parameters, props or members |
| `Markdown` | the texts |
| `Code`, `Example` | a code, and a live example |
| `Index` | the list of all the names |
| `Icon` | the icons, and the flowers of the kinds |

An own template can also use the original one, and can import other files:

```jsx
import Original from "lilact-doc/theme/Header.jsx";
import { useSite } from "lilact-doc";

export default function Header() {
	const { doc } = useSite();
	return <>
		<p className="banner">{doc.name} {doc.version} is ready!</p>
		<Original/>
	</>;
}
```

`useSite()` gives `doc` (all the pages and modules), `page` (the current one), `options` and `url(path)`, that makes an address from the current page. As the templates are drawn only once, they have no state and no events. For a script in the page, use the option `head`.

## Search

It opens with <kbd>Ctrl K</kbd>, <kbd>⌘ K</kbd> or <kbd>/</kbd>. It finds names, headings and texts, also with the first letters of the parts of a name (`uE` for `useEffect`) and with small mistakes (`usestaet`). The filters show only the pages, the components, the functions or the types.

On a phone it fills the whole screen. The filters are above the keyboard, where the thumb is, and the back button closes it.

The index is loaded when it is needed for the first time, and everything is searched in the browser. Nothing is sent anywhere, and it also works when the pages are opened from a disk.

## Without a connection

The site can be installed as an app, from the menu of the browser. After the first visit, all of its pages can be read without a connection, with the search and the examples. When there is a connection, the pages are always the newest ones.

## Options

All of them can be left out. They are in `lilact-doc.json`, and the ones that are marked with ● can also be given in the command, like `--out docs` or `--no-search`.

| Option | | What it is | Without it |
|---|---|---|---|
| `out` | ● | The folder of the site | `site` |
| `name` | ● | The name of the project | from `package.json` |
| `description` | | One sentence, for the search engines | from `package.json` |
| `entryPoints` | ● | The files that others import: files, folders or patterns | from `package.json` |
| `readme` | ● | The first page, or `"none"` | `README.md` |
| `pages` | ● | The Markdown files: files, folders or patterns. `false` for none | `docs` and the like |
| `exclude` | ● | What is left out, like `"src/old/**"` | |
| `excludeNotDocumented` | | Leaves out what has no comment | `false` |
| `sort` | | The order in a module: `"kind"`, `"name"` or `"source"` | `"kind"` |
| `theme` | ● | The folder of your templates and style | `doc-theme` |
| `customCss` | | More styles | |
| `icon` | ● | An SVG | the one of the theme |
| `links` | | Links for the header, like `{ "Blog": "https://…" }` | |
| `lang` | | The language of the texts, like `"fa"` | `"en"` |
| `head` | | HTML for the head of every page | |
| `repository` | | Its address, or `false` for no links to it | from `package.json` or `.git` |
| `gitRevision` | | The branch or the tag that the links to the sources use | `HEAD` |
| `editLinks` | | Adds a link for editing each page | `false` |
| `includeVersion` | | Shows the version | `true` |
| `libraries` | | What the live examples can import | |
| `code` | ● | Whether the code is read | `true` |
| `math` | ● | Whether `$` begins a formula | `true` |
| `search` | ● | The search | `true` |
| `live` | ● | The live examples | `true` |
| `pwa` | ● | Reading without a connection | `true` |

The command also has `--config <file>`, `--port <number>` for `--watch`, and `--help`.

### Coming from typedoc

Your comments work as they are. If there is a `typedoc.json`, or `typedocOptions` in `tsconfig.json`, it is used, and you have nothing to change. These options are understood: `entryPoints`, `entryPointStrategy` (`expand`), `out`, `name`, `readme`, `projectDocuments`, `exclude`, `excludeNotDocumented`, `customCss`, `favicon`, `navigationLinks`, `gitRevision`, `sourceLinkTemplate`, `disableSources`, `includeVersion` and `sort`. The others have no effect.

The most important difference is that lilact-doc reads the types as they are written, and doesn't run the TypeScript compiler. This makes it fast, and it also works for JavaScript and for code that has errors. But it can't show a type that nobody has written: if a function has no return type, there is none in its documentation.

## In your own program

The command is made of a few functions:

```js
import { findProject, makeSite, writeSite } from "lilact-doc/node";

const project = findProject(".", { out: "public/docs" });
const { files, doc } = makeSite(project);
writeSite(project, files);
```

`files` is a `Map` with the path and the content of each file. `doc` has everything that is known about the project, for other uses.

The main entry needs no disk, so it also works in a page, for example in an editor. It takes a `resolver`, the same kind of function that `Lilact.resolver` is, and it gives the source of a file:

```js
import { readDoc, drawSite, searchItems, search } from "lilact-doc";

const doc = readDoc({
	name: "my-app",
	resolver: path => files[path],
	entries: ["src/index.tsx"],
	readme: "README.md",
	pages: ["docs/start.md"],
});

doc.modules[0].entries;                  // what is documented
search(searchItems(doc), "button");      // what the search finds

const site = drawSite(doc, {
	base: name => templates[name],         // the files of lilact-doc/theme
	theme: name => files[`doc-theme/${name}`],
});
site.files.get("index.html");
```

`drawSite` also takes the options as the third argument. With `drawMath: (formula, is_block) => html` you can use another library for the formulas.

## What comes next

- **0.2**: an editor for the pages, with the formulas and the examples in their places. It will also be exported, for using it in other programs.
- **0.3**: notebooks, where the examples of a page work together.

They will be off until you turn them on.

## License

BSD-2-Clause. The fonts in `theme/fonts` have the license of `theme/fonts/LICENSE.txt`.
