---
title: First steps
description: Install it, and draw the first button.
---

Draw a button, and change this code:

```tsx live
import { useState } from "react";
import { Button } from "petal-ui";

export default function App() {
  const [count, setCount] = useState<number>(0);
  return <Button tone="lilac" onPress={() => setCount(count + 1)}>Pressed {count} times</Button>;
}
```

The last value of an example is drawn too:

```jsx live
<p>2 + 3 = <b>{2 + 3}</b></p>
```

## With a hook

See {@link useCounter} and [the button](../src/Button.tsx).
