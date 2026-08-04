import { type ComponentProps } from "solid-js"

const mark = "/assets/unsigned-logo-mark.png"

export const Mark = (props: { class?: string }) => {
  return (
    <svg
      data-component="logo-mark"
      classList={{ [props.class ?? ""]: !!props.class }}
      viewBox="0 0 20 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <image href={mark} width="20" height="20" preserveAspectRatio="xMidYMid slice" />
    </svg>
  )
}

export const Splash = (props: Pick<ComponentProps<"svg">, "ref" | "class">) => {
  return (
    <svg
      ref={props.ref}
      data-component="logo-splash"
      classList={{ [props.class ?? ""]: !!props.class }}
      viewBox="0 0 80 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <image href={mark} x="0" y="10" width="80" height="80" preserveAspectRatio="xMidYMid slice" />
    </svg>
  )
}

export const Logo = (props: { class?: string }) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 234 42"
      fill="none"
      classList={{ [props.class ?? ""]: !!props.class }}
    >
      <image href={mark} width="42" height="42" preserveAspectRatio="xMidYMid slice" />
      <text
        x="54"
        y="28"
        fill="var(--icon-strong-base)"
        font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
        font-size="21"
        font-weight="560"
        letter-spacing="-0.6"
      >
        unassigned
      </text>
    </svg>
  )
}
