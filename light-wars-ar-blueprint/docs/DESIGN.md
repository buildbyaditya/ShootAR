# Visual & Interaction Design — Light Wars AR

## Design language

Bright futuristic competitive sport:
- liquid-glass HUD
- restrained holographic overlays
- high readability
- strong depth cues
- low visual clutter
- clear virtual-vs-real separation

## Color roles

Do not hard-code a single visual palette into gameplay logic. Use semantic tokens:
- `surface.glass`
- `surface.panel`
- `text.primary`
- `text.secondary`
- `accent.player`
- `accent.teamA`
- `accent.teamB`
- `state.warning`
- `state.error`
- `state.success`

## Liquid Glass controls

Components:
- `GlassButton`
- `GlassIconButton`
- `GlassControlCluster`
- `GlassRadialMenu`
- `GlassPanel`
- `GlassSlider`

Rules:
- minimum touch target 44–48 CSS px
- visible pressed state
- keyboard accessibility where applicable
- reduced-motion alternative
- blur fallback
- safe-area aware
- no important control placed over critical camera content

## HUD layout

Left:
- movement joystick

Right:
- FIRE
- RELOAD
- WEAPON

Top:
- match state
- connection indicator
- objective/distance

Bottom:
- HP/shield
- compact weapon/ammo state

Center:
- minimal reticle/hit feedback only

## Interaction feedback

Every action gets:
- visual state
- optional haptic state
- audio state

Critical feedback cannot depend on sound alone.

## Responsive behavior

Support:
- 320px+ widths
- portrait
- landscape
- browser UI expansion/collapse
- safe areas
- touch coarse pointers

## Accessibility

- reduced motion
- reduced effects
- captions
- high contrast
- large controls
- left-handed layout
- mono audio
