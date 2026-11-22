/** Text effects: tags that animate letters in dialogue. Ren'Py has no such tags of its own, so the game gets a small file that defines them. */

export const TEXT_EFFECTS = ['shake', 'wave'] as const
export type TextEffect = (typeof TEXT_EFFECTS)[number]

export const TEXT_EFFECTS_FILE = 'text_effects.rpy'

/** A kept (unescaped) effect tag in compiled text: `{shake}`, `{wave=6}`. An escaped `{{shake}` does not count. */
const USED = /(^|[^{])\{(shake|wave)(=\d{1,2})?\}/

/** Whether compiled Ren'Py text uses a text effect tag. */
export function usesTextEffects(compiled: string): boolean {
  return USED.test(compiled)
}

/**
 * The game file that defines the effect tags. Each letter between the tags becomes its own small text that moves:
 * {shake} jitters, {wave} bobs up and down one letter after another. A number sets the strength: {shake=4}, {wave=8}.
 * Style tags inside ({b}, {color=…}…) still apply; waits and speed tags pass through.
 */
export const TEXT_EFFECTS_RPY = `transform text_shake(strength=2, delay=0.0):
    pause delay
    block:
        linear 0.05 xoffset strength yoffset -strength
        linear 0.05 xoffset -strength yoffset strength
        linear 0.05 xoffset strength yoffset strength
        linear 0.05 xoffset -strength yoffset -strength
        repeat

transform text_wave(height=4, delay=0.0):
    yoffset 0
    pause delay
    block:
        ease 0.4 yoffset -height
        ease 0.4 yoffset height
        repeat

init python:

    TEXT_STYLE_TAGS = ("b", "i", "u", "s", "color", "size", "font", "alpha", "k", "plain", "outlinecolor")

    def text_effect_letters(contents, letter):
        rv = [ ]
        opened = [ ]
        index = 0

        for kind, text in contents:
            if kind == renpy.TEXT_TAG:
                name = text.lstrip("/").split("=")[0]
                if name not in TEXT_STYLE_TAGS:
                    rv.append((kind, text))
                elif text.startswith("/"):
                    for i in range(len(opened) - 1, -1, -1):
                        if opened[i].split("=")[0] == name:
                            del opened[i]
                            break
                else:
                    opened.append(text)
            elif kind == renpy.TEXT_TEXT:
                for ch in text:
                    if ch == " ":
                        rv.append((renpy.TEXT_TEXT, ch))
                    else:
                        shown = "".join("{" + t + "}" for t in opened) + ch.replace("{", "{{")
                        rv.append((renpy.TEXT_DISPLAYABLE, letter(Text(shown, substitute=False), index)))
                    index += 1
            else:
                rv.append((kind, text))

        return rv

    def text_shake_tag(tag, argument, contents):
        strength = int(argument) if argument else 2
        return text_effect_letters(contents, lambda d, i: At(d, text_shake(strength, (i % 4) * 0.025)))

    def text_wave_tag(tag, argument, contents):
        height = int(argument) if argument else 4
        return text_effect_letters(contents, lambda d, i: At(d, text_wave(height, (i % 10) * 0.08)))

    config.custom_text_tags["shake"] = text_shake_tag
    config.custom_text_tags["wave"] = text_wave_tag
`
