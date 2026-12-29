import { forwardRef, memo, type HTMLAttributes } from "react";

type CardProps = HTMLAttributes<HTMLDivElement> & { /** The title at the top. */ title: string };

/** A box with a title. */
export const Card = memo(forwardRef<HTMLDivElement, CardProps>(({ title, children, ...props }, ref) => <div ref={ref} {...props}><h3>{title}</h3>{children}</div>));
