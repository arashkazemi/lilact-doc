# A library

```tsx live
import { stars } from "stars";
render(<output>{stars(4)}</output>);
```

```jsx live hide
<em>Only the result</em>
```

```jsx live
import { HashRouter, Link, Route, Routes } from "lilact";

<HashRouter>
  <Link to="/b">go</Link>
  <Routes><Route path="/" element={<i>first</i>}/><Route path="/b" element={<i>second</i>}/></Routes>
</HashRouter>
```
