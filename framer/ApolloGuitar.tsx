import { addPropertyControls, ControlType } from "framer"

/* =====================================================================
   ApolloGuitar — Framer code component for apollodevelopment.io/guitar
   Embeds the Apollo Guitar practice studio (GitHub Pages).
   Give the component Fill width and a fixed/viewport height
   (e.g. 100vh minus your nav). The app scrolls inside the frame so its
   pop-ups (session summary, file viewer) stay on screen.
   ===================================================================== */

type Props = {
    url: string
    theme: "auto" | "dark" | "light"
    radius: number
    style?: React.CSSProperties
}

export default function ApolloGuitar({ url, theme, radius, style }: Props) {
    const src = (() => {
        try {
            const u = new URL(url)
            u.searchParams.set("embed", "1")
            if (theme !== "auto") u.searchParams.set("theme", theme)
            return u.toString()
        } catch {
            return url
        }
    })()

    return (
        <iframe
            src={src}
            title="Apollo Guitar"
            // microphone: detects real playing time
            // autoplay / encrypted-media: YouTube + Spotify backing tracks
            // screen-wake-lock: keeps phones awake during a session
            allow="microphone; autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write; screen-wake-lock"
            allowFullScreen
            style={{
                width: "100%",
                height: "100%",
                border: 0,
                borderRadius: radius,
                background: "#0a0e11",
                display: "block",
                ...style,
            }}
        />
    )
}

ApolloGuitar.defaultProps = {
    url: "https://rchase-sudo.github.io/guitar/",
    theme: "auto",
    radius: 0,
}

addPropertyControls(ApolloGuitar, {
    url: { type: ControlType.String, title: "App URL" },
    theme: {
        type: ControlType.Enum,
        title: "Theme",
        options: ["auto", "dark", "light"],
        optionTitles: ["Auto", "Dark", "Light"],
    },
    radius: { type: ControlType.Number, title: "Radius", min: 0, max: 40, unit: "px" },
})
