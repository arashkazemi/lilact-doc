# First steps

Each Markdown file in the folder `docs` is a page. Their names begin with a number, so they are in this order in the index.

## Before you begin

1. What somebody needs
2. What to do first
3. How to see that it works

## A live example

It runs in the page, and the readers can change it.

```jsx live
import { useState } from "react";

export default function Hello() {
  const [count, setCount] = useState(0);
  return <button onClick={() => setCount(count + 1)}>Pressed {count} times</button>;
}
```
