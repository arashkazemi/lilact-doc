# lilact-doc

Makes a documentation site from the code and the Markdown files of a project. It works without any configuration, for JavaScript, TypeScript, React and [Lilact](https://lilact.dev).

![A site in the dark and in the light theme, and the search on a phone](pictures/lilact-doc.png)

```bash
npx lilact-doc
```

That's all. It writes the site into the folder `site`, and you can put it on any server, like GitHub Pages.

- **Your code and your texts together.** It reads what your package exports, with its comments and types, and your `README.md` and `docs` folder.
- **Templates in JSX.** Every part of the page is a small component, and you can replace any of them. They are drawn while the site is made, so the pages need no framework.
- **An editor in the finished page.** `npx lilact-doc --edit` opens the site for writing: the pages, the formulas, and also the comments of your code.
- **An assistant**, if you want one, with the model of your choice. It reads your code, tries its examples, and proposes texts. You accept or refuse each of them.
- **It tells what isn't described**, and which links, parameters and names are wrong.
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

If there is nothing yet, [begin a project](#beginning-a-project) with `npx lilact-doc --edit` in an empty folder.

A folder that has no code is fine too. All of its Markdown files become a site, so it is also good for notes and books.

## Writing in the browser

```bash
npx lilact-doc --edit
```

It shows an address, like `http://localhost:4400/#token=…`. Open that one: it also has the [token](#the-token) that saving needs.

The site is now open for writing. You write in the finished page, and only the part where you are shows its Markdown. Everything is saved into the files of your project while you write.

![Writing a text and a formula, and the same page on a phone](pictures/editor.png)

- **Click on a text and write.** Everything else fades away until you move the mouse.
- **Press `/`** for a list of what can be added: headings, lists, notes, codes, live examples, tables, formulas and pictures. You can also write the Markdown, like `#` or `-`.
- **Select a text** for making it bold, a link, a code or a formula.
- **Formulas** show their result while you write them, and you don't have to know LaTeX. See [Writing formulas](#writing-formulas).
- **Tables** are edited in their cells. <kbd>Tab</kbd> goes to the next one, and makes a new row at the end. A part of a spreadsheet can be pasted.
- **Pictures** can be dropped or pasted. They are kept in `docs/pictures`.
- **What you paste** from a page or from a text editor becomes Markdown.
- **A link** is followed with <kbd>Ctrl</kbd> and a click. If you point at it, or the caret is in it, a bar shows where it leads, with *Open*.
- **`[[`** offers the names of your code, and makes a link of the one you choose.

The button <kbd>⋯</kbd> has the rest: a new page, the name, the order and the file of the page, and removing it. *Done* shows the page as the readers see it.

### Writing formulas

Press `/` and choose *Formula*, or <kbd>Ctrl M</kbd> inside of a text. Below the formula is its result, and what can be put into it.

**You can fill in a formula without its code.** Choose a fraction, a sum or a matrix, and its fields come with their names, like *Top* and *Bottom*, or *From* and *To*. A matrix, the cases of a function and several lines are a small table to type into, with buttons for its rows and columns, and for the brackets. <kbd>Tab</kbd> goes to the next field, and after the last one out of this part. <kbd>Enter</kbd> goes to the next row, or makes a new one, and <kbd>Esc</kbd> goes back to the code.

What is still empty is a box in the result. **Press any part of the result to change it.** Parts can be inside of each other: *Fraction › Root* shows where you are, and goes to the outer ones.

If you like to write the code:

- **Find a sign by its meaning.** Write `less or equal`, `root` or `real numbers` into the field, and press <kbd>Enter</kbd>. All the signs are also in groups, like *Calculus*, *Greek* and *Chemistry*. *Examples* has whole formulas to begin with.
- **`\` offers the names while you write**, like `\frac` and `\alpha`. A meaning works there too: `\root` gives `\sqrt{}`.
- <kbd>Tab</kbd> goes to the next empty place, like from the upper part of a fraction to the lower one, and then out of it. <kbd>Shift Tab</kbd> goes back. If something is selected, it goes into the part that you choose.
- **What you open is closed by itself**: `{`, `\left(` and `\begin{cases}`.
- **Matrices** and formulas with several lines get a new row by <kbd>Enter</kbd> at the end of a row.
- **A mistake is told in plain words**, like *\alfa isn't known*, and often there is a button that corrects it. The last good result stays until then.
- **From a paper.** If you paste a text that has `\( \)`, `\[ \]`, `\begin{equation}` or `\begin{align}`, they become formulas.

### The comments of the code

The texts in the pages of the API come from the comments of your code, and they are edited in the same way. Click on a text, and write. If something has no comment yet, click on *Describe it*.

Only the text inside `/** */` is changed. The code, the style of the comment and the lines that you haven't changed stay as they are, so you see in git only what you have written. The tags are below the text, like `@param size - How large it is`, and `/` offers the parameters that aren't described yet.

### What isn't described

<kbd>⋯</kbd> and *What is missing* opens a list with everything that has no description yet, and with what is wrong: links that lead nowhere, and parameters that the code doesn't have any more. Each line leads to its place. The [command](#checking-it) shows the same list.

### The keys

| Key | |
|---|---|
| <kbd>/</kbd> | adds something |
| <kbd>Enter</kbd>, <kbd>Shift Enter</kbd> | a new paragraph, or a new line |
| <kbd>Tab</kbd>, <kbd>Shift Tab</kbd> | moves an item of a list in or out. In a formula, goes to the next empty place |
| <kbd>Ctrl B</kbd> <kbd>Ctrl I</kbd> <kbd>Ctrl E</kbd> <kbd>Ctrl K</kbd> <kbd>Ctrl M</kbd> | bold, italic, code, link, formula |
| <kbd>Ctrl Alt 1</kbd> to <kbd>6</kbd>, <kbd>0</kbd> | a heading, or a usual text |
| <kbd>Alt ↑</kbd> <kbd>Alt ↓</kbd> | moves the paragraph. The handle beside it can also be dragged |
| <kbd>Esc</kbd>, then <kbd>Shift ↑</kbd> <kbd>Shift ↓</kbd> | selects whole paragraphs, for copying, moving or removing them |
| <kbd>Ctrl</kbd> and a click, <kbd>Alt Enter</kbd> | opens a link: a page of the site here, and others in a new tab |
| <kbd>Ctrl Z</kbd>, <kbd>Ctrl Shift Z</kbd> | undo and redo |
| <kbd>Ctrl S</kbd> | saves at once. Otherwise it happens by itself |

On a Mac, <kbd>⌘</kbd> takes the place of <kbd>Ctrl</kbd>. On a phone, the buttons are above the keyboard.

### When a file is changed somewhere else

You can use your code editor at the same time. If a file is changed there, the page takes it over. If both of you have changed the same line, *Changed at two places* appears, and you choose between the two versions. Nothing is overwritten without asking.

If the server is stopped, you can go on writing. The texts wait in the browser, and are saved when the server is back.

### The token

Everything that is saved needs a token, so another program or another user of your computer can't change your files through the server. The command shows a new one at every start:

```
  http://localhost:4400/#token=5b0c…

  Saving needs this token. It is accepted for 2 hours. The address above has it already.
  5b0c…
```

If you open the site without it, the page asks for it. *Print a new one* in that window shows a new token in the command line, and then the older one isn't accepted anymore. Without the token you can still write, but it only stays in your browser until you give it. The token is kept in the browser, so other tabs have it too, and it is never in the pages or in what the server answers.

After two hours the token expires, and the page asks for a new one as soon as you stop typing. Press *Print a new one*, and copy it from the command line, or open the address that is shown with it. What you write in the meantime isn't lost, and is saved then. If you have several tabs open, you only do it in one of them. Another time can be given, in minutes, hours or days, or `never`:

```bash
npx lilact-doc --edit --token-time 8h
```

### All the files of the project

```bash
npx lilact-doc --edit --files
```

The button with the brackets at the top now opens the files at the side: the code, the styles, `package.json`, and the templates of these pages. So you can change a component and its documentation in the same window.

![A component at the side of its page](pictures/files.png)

- **It is saved while you write**, and the page takes the change over without being loaded again: its texts, its types and its live examples.
- **A mistake isn't saved.** Its line is marked, and the file stays as it was until you correct it, so the bundler and the page always have something that works. *Save it anyway* is there too.
- **Files** can be made with the plus, and renamed or removed below the code. Write a part of a name and press <kbd>Enter</kbd> to open a file.
- **What can come next** is offered while you write, and by <kbd>Ctrl</kbd> <kbd>Space</kbd>: the names in the file, the components, hooks and functions of the project, the props of a component and the values that they can have, the files and packages for an import, tags, attributes and styles. What isn't imported yet is imported by choosing it. <kbd>Enter</kbd>, <kbd>Tab</kbd> or a click takes it, and <kbd>Escape</kbd> closes the list. It doesn't know the types of everything, so after a dot it shows what is usual.
- **The keys:** <kbd>Tab</kbd> and <kbd>Shift</kbd> <kbd>Tab</kbd> move lines, <kbd>Ctrl</kbd> <kbd>/</kbd> makes a comment, <kbd>Ctrl</kbd> <kbd>S</kbd> saves at once. <kbd>Escape</kbd> and then <kbd>Tab</kbd> leaves the code.

**It is a switch of its own, because who can change the code can run something on your computer.** So whoever has the token can do that too. Without the token, these files can't even be read. What git ignores, `.git`, `node_modules`, and files like `.env` and private keys can't be opened at all, and nothing outside of the folder.

#### The templates

*Templates of these pages* has all the [templates](#templates) and `style.css`. The page is drawn with your change while you write, before anything is saved. The first change makes your own copy in `doc-theme`, so `--eject` isn't needed, and *Use the original* removes it again. If a template has a mistake, also one that only shows when it is drawn, or one that never comes to an end, you see its line, and the last good page stays.

#### The packages

*Packages*, above the files, shows what the project uses from npm, and what of it isn't installed yet. Write a name to add one, like `zustand` or `react@19`. The names that are like it are suggested, and *Only for development* puts it there. *Look for newer versions* shows what can be updated. The list is the one in the `package.json`, and *not installed* means that the package is in it, but not in `node_modules`.

It uses the package manager of your project, npm, pnpm, yarn or bun, by its lock file, and you see what that says. Only the names of packages are taken, no addresses. Installing can run scripts of a package on your computer, as it does in the terminal, so look at the name before you press *Install*. The suggestions ask the registry of npm for what you have written.

#### The bundler

If the `package.json` has a script `watch`, `build:watch`, `watch:build`, `bundle:watch` or `watch:bundle`, it is started too, and ends with lilact-doc. What it says is below the files, and it opens by itself if there is a problem.

```json
{ "scripts": { "watch": "lilact-bundler --watch --hot --entry src/main.jsx --name app --out public/dist" } }
```

Another command can be in the [options](#options), like `"bundler": "npx vite build --watch"`, or behind `--bundler`. One that doesn't stay running is started again after every change that you make in the page. `"bundler": false` or `--no-bundler` is for none.

#### Your app

*Docs* and *App*, beside the name of the project, choose what is shown: its documentation, or the page of the project itself. The code stays at the side. What you have done in the app stays while you switch. <kbd>⋯</kbd> also opens it in a tab. After a change it takes what is new as soon as the bundler is ready. With [`lilact-bundler --hot`](https://arashkazemi.github.io/lilact/#in-a-bundle), only the components that are changed are replaced, and the app keeps its state. With another bundler, the page is loaded again.

While the app is shown, the button with the pointer opens the [inspector](https://arashkazemi.github.io/lilact/#the-inspector): the components, what they have, and why they were drawn. It is for the apps that use Lilact 1.6 or newer. <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>L</kbd> in the app does the same while its debug mode is on. If the app has another server, add `import "lilact/inspector"` to the code that is only for the development, unless its bundler puts the inspector beside the bundle.

For the component that is chosen in the inspector, *Open its code* shows at the side what it returns, and *Open where it is used* shows the place that it is written in. This needs Lilact 1.7.1 or newer, and a bundle that knows its files: one of `lilact-bundler` with `--hot` or `--mode development`, or a page without a bundler.

It is found if it is `index.html`, or in `public`, `static`, `www` or `demo`, also if you make it later. Otherwise tell it with the option `app` or `--app`. If your project has a server of its own, like the one of Vite, start that one and give its address:

```json
{ "app": "http://localhost:5173" }
```

The app has a port of its own, so for the browser it is another site: its scripts can't see the token, and can't change your files. Only who has the token gets its address, and hidden files and secrets are never given.

### Beginning a project

```bash
mkdir my-shop && cd my-shop
npx lilact-doc --edit --files
```

In an empty folder, the page asks what the project begins with:

![The page of an empty folder](pictures/start.png)

- **App** is the small project of `npm create lilact`, with an app in TypeScript and its documentation.
- **Only documentation** is a first page and the folder `docs`.
- **From a template** takes any of these:

| | |
|---|---|
| `owner/repo` | a public repository of GitHub |
| `owner/repo/folder`, `owner/repo#branch` | a folder in it, or another branch or tag. Both can be together |
| `https://gitlab.com/owner/repo` | an address of GitHub, GitLab or Codeberg, also of a folder in a repository |
| `npm:name`, `npm:name@1.2.0` | a package. From the ones for `npm create`, it is the folder `template` |
| `../my-template`, `~/my-template` | a folder of your computer |

Then you see its files and its commands, and give the project a name. Nothing is written before that. The name also comes into the `package.json`, and the address of the template's repository is removed from it.

With `--files`, the next step is *Install the packages*. Then the [bundler](#the-bundler) starts, and the app opens. Without `--files`, the page tells the commands for it.

A command can begin it too, for example in the README of your template. Every repository is one, so there is nothing to prepare:

```bash
npx lilact-doc --edit --files --template owner/repo
```

**A template is the code of somebody else.** So until you install its packages, only its files are written: its commands don't run, and its settings and its own templates of the pages aren't used. After that, it is a program like any other, so look at where it is from. What is in the folder before, like a `README.md` or a license, stays as it is. Links, and files that can have secrets or change how the packages are installed, like `.env` and `.npmrc`, are left out, and a template with a path that leads out of the folder is refused. No other tool is needed for the download, as lilact-doc reads the archive of the repository by itself.

### Only for writing

It also works alone, in any folder. In an empty one, choose *Only documentation* or *Begin with an empty page*:

```bash
mkdir notes && cd notes
npx lilact-doc --edit
```

The server can only be reached from your computer. It only reads and writes Markdown files, pictures and the comments of the code, or [all the files](#all-the-files-of-the-project) if you want that, only in this folder, only for its own pages, and only with the [token](#the-token). See also [what keeps it safe](#what-keeps-it-safe).

## The assistant

Most of the small packages have good code and almost no documentation. An assistant can write the first version of it, and you decide what stays. Press the button with the bubble while you are [editing](#writing-in-the-browser).

![The assistant at the side, and a text that it proposes](pictures/assistant.png)

1. **Connect a model.** With [OpenRouter](https://openrouter.ai) you choose a model and press *Connect to OpenRouter*. It asks you there, and brings you back. You need no key, and you can set a limit for the costs there.
2. **Tell what should be written**, or press *Write* beside something that isn't described. You can also select a text and ask about it.
3. **Decide.** Each proposal appears at its place in the page, with what is new and what goes away. *Accept* saves it into the file, *Accept and edit* lets you go on writing there, and *Refuse* forgets it.

It looks at your pages, at the code and at where a name is used, mostly in the tests. It runs its examples before it proposes them, so an example that fails doesn't come to you. You can go to other pages and write while it works. The proposals wait in your browser, also after you close it.

**It does what you ask, and not more.** If you name a component or a page, it can only propose texts for this one. If it wants to write about something else too, it asks you first: *Allow*, *Allow everything*, or *No*. If your request names nothing, like "Write a page about the colors", it is one page or one description. The buttons *Write* and *Write all of them* tell it by themselves what they are about.

It can use its tools 30 times for one request, like reading something or trying an example. Then it stops, and you decide whether it should *Go on*. The option `actions` changes this number.

**It only works while the page is open.** The page itself talks to the provider, and your server knows nothing about it. If you press *Stop*, or close the tab, it ends.

A small model often makes things up, so choose a good one, and read what you accept. Below the text you see what it has cost so far, if the provider tells it.

### Your own rules

```json
{
  "assistant": {
    "model": "the/model",
    "instructions": "Write in British English. Call the users \"readers\". Don't give examples for the hooks.",
    "actions": 20
  }
}
```

All of them can be left out. The `instructions` come after its own rules, that you find in `src/assistant/run.js` of the package. The `model` is only written into the form, and you can change it there. `"assistant": false` turns all of it off, and then nothing of it is loaded.

### Other providers

*Use a key or another address* takes everything that understands the same requests as OpenAI (`/chat/completions`, with tools):

| | Address |
|---|---|
| OpenRouter, with a key | `https://openrouter.ai/api/v1` |
| Anthropic | `https://api.anthropic.com/v1` |
| Google | `https://generativelanguage.googleapis.com/v1beta/openai` |
| Ollama, on your computer | `http://localhost:11434/v1`, without a key |
| LM Studio, on your computer | `http://localhost:1234/v1`, without a key. Turn on *CORS* in its server |

With the last two, nothing leaves your computer. OpenRouter is the one that it is made for. The others are new, and can have their own surprises.

**Some providers don't answer to a page**, like the one of OpenAI. Then a small proxy on your computer can ask them for the page. The key stays there, so the page doesn't have it at all:

```js
// proxy.mjs
import http from "node:http";

const provider = "https://api.openai.com/v1", page = "http://localhost:4400"; // the address of lilact-doc

http.createServer(async (request, response) => {
	if (request.headers.origin !== page) return response.writeHead(403).end(); // nobody else can use your key
	const headers = { "Access-Control-Allow-Origin": page, "Access-Control-Allow-Headers": "authorization, content-type" };
	if (request.method === "OPTIONS") return response.writeHead(204, headers).end();
	const stop = new AbortController;
	response.on("close", () => stop.abort());
	try {
		let body = "";
		for await (const x of request.setEncoding("utf8")) body += x;
		const answer = await fetch(provider + request.url, {
			method: request.method, body: body || undefined, signal: stop.signal,
			headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.KEY}` },
		});
		response.writeHead(answer.status, { ...headers, "Content-Type": answer.headers.get("content-type") });
		for await (const x of answer.body) response.write(x);
		response.end();
	}
	catch { response.destroy(); }
}).listen(4401, "127.0.0.1");
```

Start it with `KEY=… node proxy.mjs`, and use the address `http://localhost:4401` without a key.

### What keeps it safe

- **What is sent.** What the assistant reads goes to the provider: the texts, the comments and the code of what you ask about, and the lines where a name is used. It is told to read only what a request needs, and it can't read more than 150,000 letters for one. Of the files that aren't a part of the documentation, like the tests, it only gets the places around a name that it looked for. Below each answer you see how much was sent, and what. The next request doesn't send it again.
- **What is never sent:** what git ignores, files like `.env` and private keys, and what looks like a key or a password in the code. This can't find everything, so don't keep any in your code. If your code is private, choose a provider that you trust with it, or a model on your computer.
- **The key** is only in your browser, and is only sent to the address that you gave. It is forgotten when you close the tab, unless you choose *Remember it in this browser*. An address without `https` is only possible on your own computer.
- **It can only propose**, and only for [what you asked](#the-assistant). The page checks this for every step, so it doesn't depend on the model. It can't save, remove or rename anything, or change the code. Only texts and comments are changed, and only after you accept them.
- **Files can have a text that misleads a model.** So it can't propose anything that runs or loads something from elsewhere, like scripts, or pictures from other addresses. When it tries an example, the example is closed off: it can't see the page, your files or the key, and it can't send anything away.
- **The live examples** run in closed frames while the site can be edited, whoever has written them. With `--edit`, a script in a Markdown file doesn't run either.

### In a published site

If a [published site can be edited](#an-editor-in-the-published-site), the assistant can be there too, with `"assistant": { "published": true }`. The readers use their own connection, and what is accepted stays in their browser.

## An editor in the published site

With `"editor": true` in the [options](#options), the site itself can be edited, also after it is installed as an app and without a connection. The readers see a pen at the top. What they write stays in their browser, and the pages, the menu and the search show it there. Then they can:

- **write it into the project**, by choosing its folder on their computer. This needs Chrome or Edge, and not on a phone.
- **download the changed files** as a ZIP, in all the browsers.

It is turned off without this option, and then nothing of it is in your site. The editor is about 190 KB, or 260 KB with Lilact, and it is only loaded when somebody presses the pen. The site also has the sources of your pages and of the code that is documented, because the pages are made from them again. So don't use it if your code is private. To work in all the browsers, the site has to come from an address with `https`.

## Writing pages

Every Markdown file in the folder `docs` is a page. The folders inside it are the groups in the menu, and an `index.md` tells about its folder.

```
docs/
  01-start.md
  02-usage.md
  guides/
    index.md
    testing.md
```

The numbers are for the order, and don't appear anywhere. The title is the first heading. The first page is shown exactly as your `README.md` is, so its title is the one that is written there. You can also set these at the beginning of a page, and each one can be left out:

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

The code has colors, and can have a title: ```` ```jsx title="App.jsx" ````. Texts that are written from right to left are shown that way by themselves.

### Links

Use the same links that work on GitHub, like `[the button](../src/Button.tsx)` or `[the usage](02-usage.md#colors)`. They lead to the right page of the site.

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

The formulas are drawn while the site is made, so the readers get no script for them. `$5 or $10` stays as it is. A mistake in a formula is shown at its place. KaTeX is a part of lilact-doc, so there is nothing else to install. To draw them with something else, see [`drawMath`](#in-your-own-program).

### Live examples

Add `live` to a code, and it runs in the page. In the [editor](#writing-in-the-browser), the button *Live* in the corner of a code does this:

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

The readers can change it, and see the result while they are typing. The state stays as it is. What is shown is the default export, or what is given to `render(<App/>)`, or simply the last value, like `<b>{1 + 2}</b>`. The inside of a component is also enough, and so is an example without its imports: the hooks and the names of your package are imported for it.

````md
```tsx live
const [count, setCount] = useState(0);

return <Button onPress={() => setCount(count + 1)}>Pressed {count} times</Button>;
```
````

- JSX and TypeScript work, and `react` and `lilact` can be imported.
- Your own package can be imported by its name. Its sources are put into the site, so it runs without being published or built.
- Other libraries should be in the [options](#options). They can come from a file or an address:

```json
{ "libraries": { "chart.js": "https://esm.sh/chart.js", "my-data": "docs/data.js" } }
```

  This is also needed for the libraries that your own package imports, if its examples should run. When such a library uses React, let it use the one of the page: `"https://esm.sh/@radix-ui/react-dialog?external=react,react-dom"`.

- `live fixed` shows an example that can't be changed, and `live hide` shows only its result.
- `live console` also shows what the example writes to the console, like `console.log(count)`. It can be together with the others: `live hide console`.

In the editor, *Code* and *Console* beside the button *Live* do the same as `hide` and `console`.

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

### The source

*Source* beside a name shows its code at the side of the page, at the right line. <kbd>Ctrl</kbd> or <kbd>⌘</kbd> with the click opens it in the repository, and so does the arrow above the code.

- **With `--edit`**, it can be changed there while the page is edited, and the page follows. This doesn't need `--files`. After *Done*, it is only for reading.
- **With `--watch`**, it is the file on your computer.
- **In a published site**, it is loaded from GitHub when somebody asks for it, so the code isn't a part of your site. If the repository isn't public or is somewhere else, the button is a link to it.

`"disableSources": true` leaves it out. If you have an `Entry.jsx` of your own from an older version, its button stays a link. The [original](https://github.com/arashkazemi/lilact-doc/blob/HEAD/theme/Entry.jsx) shows what is new: `doc.sourcePlace` and `data-source`.

## Checking it

```bash
npx lilact-doc --check
```

It lists what isn't described yet, and what is wrong: links that lead nowhere, parameters and props that the code doesn't have, and names in `{@link}` that don't exist. If something is wrong, the command fails, so it can be one of your tests:

```json
{ "scripts": { "test": "node --test && lilact-doc --check" } }
```

What is only missing doesn't fail.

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

It is now in `doc-theme/Header.jsx`, and is used instead of the original one. With [`--edit --files`](#the-templates) you can also change them in the page, and see the result while you write. These can be changed:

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

`useSite()` gives `doc` (all the pages and modules), `page` (the current one), `options` and `url(path)`, that makes an address from the current page. If you change `Entry`, `Members` or `Module`, keep `<Editable of={entry}>` around the text of a comment, as this is how the editor finds it. As the templates are drawn only once, they have no state and no events. For a script in the page, use the option `head`.

## Search

It opens with <kbd>Ctrl K</kbd>, <kbd>⌘ K</kbd> or <kbd>/</kbd>. It finds names, headings and texts, also with the first letters of the parts of a name (`uE` for `useEffect`) and with small mistakes (`usestaet`). The filters show only the pages, the components, the functions or the types.

On a phone it fills the whole screen. The filters are above the keyboard, where the thumb is, and the back button closes it.

The index is loaded when it is needed for the first time, and everything is searched in the browser. Nothing is sent anywhere, and it also works when the pages are opened from a disk.

## Without a connection

The site can be installed as an app, from the menu of the browser. After the first visit, all of its pages can be read without a connection, with the search and the examples. When there is a connection, the pages are always the newest ones.

## Publishing it

The folder `site` can be put on any server. For GitHub Pages there is a command, that you run only once:

```bash
npx lilact-doc --github
```

It writes the workflow `.github/workflows/docs.yml`, that makes the site again after every push to your main branch. Then:

1. In the settings of the repository, choose *GitHub Actions* as the source of *Pages*. The command shows the address of this page.
2. Commit the file and push it. After a minute the site is at `https://<you>.github.io/<repository>/`.

Nothing of the site has to be in the repository, so `site` can be in your `.gitignore`. The workflow installs the packages of the project by npm, pnpm or yarn, as its lock file tells, and it also works for a package in a folder of a larger repository. The options that you give in the command, like `--out` or `--editor`, are given there too. The file is yours: if the documentation needs something that is built first, add that step to it. An existing file is never replaced.

### For search engines

Tell where the site will be, and it can be found better:

```json
{ "url": "https://example.com/docs/" }
```

Then it has a `sitemap.xml` with all the pages that are in the index, and each page tells its own address, its *canonical* one, so a copy or another spelling of it isn't counted as another page. `--url` is the same in the command. The workflow of `--github` does it by itself, also if you have a domain of your own there. Without an address, none of this is in the site.

At the beginning of a host, like `https://docs.example.com/`, there is also a `robots.txt`. Search engines don't look for it anywhere else, so for a site like `https://<you>.github.io/<repository>/`, give them the address of the `sitemap.xml` yourself, for example in the Google Search Console.

The description of a page is the one between its first `---` lines, or its first sentence.

### For AI tools

Many people ask an assistant about a library, and it understands a text better than a page with menus and scripts. So everything is also there as Markdown:

| | |
|---|---|
| `start.html.md` | The text of `start.html`. Each page has one beside it, and tells about it in its `<head>` |
| `llms.txt` | A list of all the pages, with one sentence about each, as in [llmstxt.org](https://llmstxt.org) |
| `llms-full.txt` | Everything together, without the lists of changes |

The pages of the code have the names, the types, the descriptions and the examples. The links lead from one text to the other. To ask an assistant about your package, give it the address of `llms-full.txt`.

What is hidden from the index isn't in the lists. To leave all of them out, use `"llms": false` or `--no-llms`.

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
| `url` | ● | [Where the site will be](#for-search-engines), like `https://example.com/docs/` | no `sitemap.xml` |
| `lang` | | The language of the texts, like `"de"` | `"en"` |
| `head` | | HTML for the head of every page | |
| `repository` | | Its address, or `false` for no links to it | from `package.json` or `.git` |
| `gitRevision` | | The branch or the tag that the links to the sources use | `HEAD` |
| `editLinks` | | Adds a link for editing each page | `false` |
| `includeVersion` | | Shows the version | `true` |
| `libraries` | | What the live examples can import | |
| `code` | ● | Whether the code is read | `true` |
| `math` | ● | Whether `$` begins a formula | `true` |
| `search` | ● | The search | `true` |
| `llms` | ● | [The pages as Markdown, and `llms.txt`](#for-ai-tools) | `true` |
| `live` | ● | The live examples | `true` |
| `pwa` | ● | Reading without a connection | `true` |
| `editor` | ● | [Editing the published site](#an-editor-in-the-published-site). `--edit` doesn't need it | `false` |
| `bundler` | ● | The command that [`--files`](#the-bundler) starts, or `false` | a script like `watch` |
| `app` | ● | [The page of the project](#your-app) that `--files` can show, or `false` | like `public/index.html` |
| `assistant` | ● | [The assistant](#the-assistant): `false`, or its `model`, `instructions`, `actions` and `published` | only with `--edit` |

The command also has `--config <file>`, `--port <number>` for `--watch` and `--edit`, [`--token-time <time>`](#the-token) [`--files`](#all-the-files-of-the-project) and [`--template <place>`](#beginning-a-project) for `--edit`, [`--github`](#publishing-it), and `--help`.

### Coming from typedoc

Your comments work as they are. If there is a `typedoc.json`, or `typedocOptions` in `tsconfig.json`, it is used, and you have nothing to change. These options are understood: `entryPoints`, `entryPointStrategy` (`expand`), `out`, `name`, `readme`, `projectDocuments`, `exclude`, `excludeNotDocumented`, `customCss`, `favicon`, `hostedBaseUrl`, `navigationLinks`, `gitRevision`, `sourceLinkTemplate`, `disableSources`, `includeVersion` and `sort`. The others have no effect.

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

### The editor in your own page

The same editor is a component, for Lilact and for what is built with it:

```jsx
import { DocEditor } from "lilact-doc/editor";

function Notes() {
	const [text, setText] = useState("# My notes\n");
	return <DocEditor value={text} onChange={setText} onSave={text => save("notes.md", text)}/>;
}
```

It lives in a shadow tree, so your styles and its own ones don't disturb each other. Its [variables](#colors-and-fonts) can be set from outside, like `style={{ "--accent": "teal" }}`.

| Prop | |
|---|---|
| `value`, `onChange(text)` | the text. If you change it from outside, the editor takes it, and it can be undone |
| `defaultValue` | the first text, if you don't need `value` |
| `onSave(text)` | with <kbd>Ctrl S</kbd>, and when the text is left after a change |
| `path` | the path of the text in its project. The links and the pictures begin from it |
| `doc` | from `readDoc`. Then `[[` offers the names of the code, and they are links |
| `onAddFile(file)` | keeps a picture, and returns its path. Without it, there are no pictures |
| `onOpenLink(address)` | follows a link, which is opened with <kbd>Ctrl</kbd> and a click or with its bar. Without it, a new tab is opened |
| `assetOf(path)` | the address where a picture can be loaded from |
| `theme(name)` | the source of a template or a `style.css` of your own |
| `colors` | `"light"` or `"dark"`. Without it, the ones of the system |
| `math`, `readOnly`, `autoFocus`, `placeholder` | |
| `onHeadings(headings)` | the headings of the text, after each change of them |
| `editorRef` | gives the `Editor`, with `text`, `undo()`, `redo()`, `wrap("**")`, `insertAfter(id, text)` and so on |
| `assets` | the address of the folder of lilact-doc, for its fonts. If your bundler moves the files, copy `theme/fonts` and `dist/katex` to a folder and give its address here |

`DocView` takes the same props, and only shows the text. For a menu, `createIndex(doc)` gives the pages with their sections, and the modules with their entries, as plain data:

```js
import { createIndex, readDoc } from "lilact-doc";

const { pages, modules } = createIndex(readDoc({ resolver, pages: ["docs/start.md"] }));
pages[0].headings; // [{ id: "install", text: "Install", level: 2 }]
```

`checkDoc(doc)` gives what isn't described and what is wrong, with its place, as `{ problems, described, count }`.

`npx lilact-doc --edit` is also a function: `serve(getFiles, port, openFiles(folder), onChange, onToken, { token_time })` of `lilact-doc/node`. It gives the `address` and the `token`, and `onToken` shows a new one if the page asks for it. `token_time` is in milliseconds. With `openFiles(folder, { is_whole: true })` it is [all the files](#all-the-files-of-the-project).

### The assistant in your own program

Its tools work with everything that can read a file and show a proposal:

```js
import { applyProposal, createTools, guardTools, rulesFor, runAssistant } from "lilact-doc/assistant";

const host = {
	readDoc: () => readDoc({ resolver: path => files[path], entries: ["src/index.tsx"] }),
	read: async path => files[path],
	propose: proposal => { proposals.push(proposal); },
};
const request = "Describe Button.";
const { tools } = guardTools(createTools(host), { readDoc: host.readDoc, request, askMore: async ({ title }) => confirm(`Also ${title}?`) });

await runAssistant({
	connection: { address: "https://openrouter.ai/api/v1", model: "the/model", key },
	messages: [{ role: "system", content: rulesFor(await host.readDoc()) }, { role: "user", content: request }],
	tools,
	actions: 30,
	signal, // stops it
	onEvent: event => console.log(event),
});

for (const [path, text] of await applyProposal(proposals[0], host)) files[path] = text;
```

A proposal has a `title` and `edits`, with the text `before` and `after`. With `host.find(name)` the model sees where a name is used, and with `host.tryExample(code)` its examples are tried. That one should run them where they can't do any harm.

## Development

```bash
git clone https://github.com/arashkazemi/lilact-doc && cd lilact-doc
npm install
npm run try                            # builds it, and shows a small project for writing
npm run build && node bin/lilact-doc.js ../my-package --edit   # the same with any other folder
npm test                               # the parser, the tools and the files
npx playwright install && npm run test:browser   # everything in the browsers
```

`npm run try` works on a copy of `test/project`, so you can change everything in it. `npm run try -- --files` opens all of its files, with a small app for the button *App*.

## License

BSD-2-Clause. The fonts in `theme/fonts` have the license of `theme/fonts/LICENSE.txt`.
