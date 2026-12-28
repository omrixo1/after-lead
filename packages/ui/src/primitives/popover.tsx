import * as React from "react"
import { Popover as PopoverPrimitive } from "radix-ui"

import { cn } from "../cn"
import { Z_LAYER } from "../z-layers"

function Popover({
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Root>) {
  return <PopoverPrimitive.Root data-slot="popover" {...props} />
}

function PopoverTrigger({
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Trigger>) {
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />
}

/** Positions the popover against an element without making it a trigger (search inputs keep `type="text"`). */
function PopoverAnchor({
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Anchor>) {
  return <PopoverPrimitive.Anchor data-slot="popover-anchor" {...props} />
}

function PopoverContent({
  className,
  align = "center",
  sideOffset = 6,
  avoidCollisions = true,
  collisionPadding = 8,
  onEscapeKeyDown,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        data-slot="popover-content"
        data-al-pop=""
        align={align}
        sideOffset={sideOffset}
        avoidCollisions={avoidCollisions}
        collisionPadding={collisionPadding}
        className={cn(
          Z_LAYER.floating,
          "flex max-h-(--radix-popover-content-available-height) w-72 origin-(--radix-popover-content-transform-origin) flex-col overflow-x-hidden overflow-y-auto rounded-2xl border-0 bg-popover p-4 text-popover-foreground shadow-pop outline-none",
          className,
        )}
        onEscapeKeyDown={(event) => {
          // Close only this layer; parent Sheet/Dialog must wait for a second Esc.
          onEscapeKeyDown?.(event)
          event.stopPropagation()
        }}
        {...props}
      />
    </PopoverPrimitive.Portal>
  )
}

export { Popover, PopoverAnchor, PopoverTrigger, PopoverContent }
