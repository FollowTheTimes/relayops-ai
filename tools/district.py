"""Draw the fictional demonstration street plan. No map tiles or third-party assets."""

from pathlib import Path
from random import Random

rng = Random(6102)
svg = [
    """<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="930" viewBox="-240 -200 1440 930">
<defs>
 <pattern id="grain" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="0" cy="0" r=".6" fill="#43668a" opacity=".18"/></pattern>
 <linearGradient id="river" x2="0.2" y2="1"><stop stop-color="#10364d"/><stop offset="1" stop-color="#0b263d"/></linearGradient>
 <linearGradient id="land"><stop stop-color="#101e2e"/><stop offset=".57" stop-color="#15283a"/><stop offset="1" stop-color="#101d2c"/></linearGradient>
</defs><rect x="-240" y="-200" width="1440" height="930" fill="url(#land)"/>"""
]


def path(d, stroke, w, fill="none", extra=""):
    svg.append(f'<path d="{d}" fill="{fill}" stroke="{stroke}" stroke-width="{w}" {extra}/>')


def district(x, y, w, h, a):
    svg.append(f'<g transform="translate({x} {y}) rotate({a})">')
    dy = 0
    while dy < h:
        dx = 0
        rh = rng.randrange(14, 31)
        while dx < w:
            rw = rng.randrange(13, 49)
            if rng.random() < 0.94:
                color = rng.choice(
                    [
                        "#1b3041",
                        "#1b2d40",
                        "#142638",
                        "#192d40",
                        "#142639",
                        "#1a3141",
                        "#1e3244",
                        "#1b3043",
                    ]
                )
                if rng.random() < 0.048:
                    color = "#153837"
                svg.append(
                    f'<rect x="{dx + 1}" y="{dy + 1}" width="{rw - 2}" height="{rh - 2}" rx="2" fill="{color}" stroke="#293f54" stroke-width=".65"/>'
                )
                if rw > 25 and rng.random() < 0.53:
                    path(f"M{dx + 6} {dy + 6}h{rw - 10}v{rh - 12}h{-rw + 10}Z", "#233a4c", 0.7)
            dx += rw
        dy += rh
    svg.append("</g>")


for p in [
    (-310, -245, 550, 490, 10),
    (187, -207, 472, 466, -12),
    (555, -250, 790, 450, 12),
    (-290, 161, 530, 432, -9),
    (151, 120, 260, 304, 11),
    (431, 123, 315, 325, 0),
    (730, 110, 572, 341, 14),
    (-260, 509, 1550, 360, -3),
]:
    district(*p)
for d in [
    "M-210 220Q40 255 135 213T295 -95",
    "M128 -75L141 80L223 179L335 193L610 242L783 181L1100 73",
    "M103 432L318 337L422 324H676L976 377",
    "M122 45L272 103L572 35L802 79L1030 18",
    "M150 113L245 237L334 267L426 246L648 247L1040 329",
    "M215 362L298 212L265 40L291 -77",
    "M339 -50L386 128L335 310L336 510",
    "M402 106L450 303L467 473",
    "M547 22V165L517 202V472",
    "M656 -45L603 222V367L663 477",
    "M739 37L691 283L785 448",
    "M903 22L810 257L819 543",
    "M286 120L497 106L621 117L857 176",
    "M412 283H687L927 335",
    "M-90 372L196 308L402 379H650L924 407",
    "M-95 550L210 470L432 521L585 482L900 519L1080 580",
]:
    path(d, "#0d1c2c", 5)
    path(d, "#385368", 2.4)
    path(d, "#273d53", 1.1)
for d in [
    "M-200 124L25 169Q62 182 82 207L189 276Q270 319 372 294L438 284H624L1010 354",
    "M-110 84L112 114Q219 140 271 146L470 182Q568 201 706 179L1131 114",
    "M398 -135L413 67Q411 132 420 171V388Q420 422 436 454L501 604",
    "M657 -102L664 56Q664 87 656 147L649 362Q644 434 734 599",
    "M33 523Q241 448 305 381L377 182Q417 57 684 54L900 68Q964 89 1060 175",
    "M45 -50L96 100Q121 193 147 213L256 394L274 571",
    "M862 -58Q795 158 837 273L871 435L1131 550",
]:
    path(d, "#101f30", 9)
    path(d, "#466075", 5)
    path(d, "#243e54", 3.1)
    path(d, "#55718a", 0.5)
for x, y in [(411, 178), (651, 289), (275, 150), (647, 184), (840, 325)]:
    svg.append(
        f'<ellipse cx="{x}" cy="{y}" rx="16" ry="9" fill="none" stroke="#526c7f" stroke-width="1.6" transform="rotate(-27 {x} {y})"/>'
    )
for d in [
    "M-122 60C35 69 172 55 223 -53L152 -119L12 -91Z",
    "M729 -78Q741 48 854 18L979 47L1180 -73Z",
    "M481 300H501V380H481Z",
    "M325 99L352 91L378 129L349 139Z",
    "M637 316L608 322L611 357L632 361Z",
    "M81 263L131 276L144 312L100 335Z",
]:
    path(d, "#26504e", 1, "#163c3b")
river = "M-327 331Q-49 267 143 357C284 425 394 428 546 417C706 405 799 453 1011 376L1310 284"
path(river, "#31546b", 54)
path(river, "url(#river)", 50)
path(river, "#1b4357", 0.85, "none", 'stroke-dasharray="4 5"')
for d in [
    "M139 314L186 413",
    "M309 371L305 478",
    "M426 369Q428 449 474 526",
    "M649 365Q642 454 698 525",
    "M852 374L918 503",
]:
    path(d, "#13273a", 9)
    path(d, "#547087", 5)
    path(d, "#233b52", 3)
path(
    "M-136 -12L190 30L294 176L382 376L650 493L1065 539",
    "#536883",
    0.65,
    "none",
    'stroke-dasharray="3 5"',
)
svg.append('<rect x="-240" y="-200" width="1440" height="930" fill="url(#grain)"/></svg>')
(Path(__file__).resolve().parents[1] / "public/streets.svg").write_text("\n".join(svg), encoding="utf-8")
