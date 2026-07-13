from __future__ import annotations

import math
import shutil
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont


ROOT = Path(__file__).resolve().parent
BLACK_HOLE = ROOT / "黑洞.mov"
LOGO = ROOT / "splitspace-logo.png"
BUILD = ROOT / "promo_build"
FRAMES = BUILD / "frames"
TAIL_VIDEO = BUILD / "splitspace_tail.mp4"
TAIL_AUDIO = BUILD / "silence.aac"
TAIL_AV = BUILD / "splitspace_tail_av.mp4"
INTRO_NORMALIZED = BUILD / "blackhole_normalized.mp4"
OUTPUT = ROOT / "splitspace-promo.mp4"

WIDTH = 1280
HEIGHT = 720
FPS = 30
TAIL_SECONDS = 11.5
TOTAL_FRAMES = int(TAIL_SECONDS * FPS)
TAGLINE = "For AI native team，link the network of human space and agent space."
BRAND_NAME = "Splitspace"


def ease_out_cubic(value: float) -> float:
    return 1 - (1 - value) ** 3


def ease_in_out_cubic(value: float) -> float:
    if value < 0.5:
        return 4 * value * value * value
    return 1 - (-2 * value + 2) ** 3 / 2


def clamp(value: float, low: float = 0.0, high: float = 1.0) -> float:
    return max(low, min(high, value))


def lerp(start: float, end: float, progress: float) -> float:
    return start + (end - start) * progress


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        "/System/Library/Fonts/SFNS.ttf",
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf" if bold else "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/Library/Fonts/Arial Unicode.ttf",
    ]
    for candidate in candidates:
        try:
            return ImageFont.truetype(candidate, size=size)
        except OSError:
            continue
    return ImageFont.load_default()


def load_tagline_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
        "/System/Library/Fonts/STHeiti Light.ttc",
        "/System/Library/Fonts/Supplemental/Arial.ttf",
    ]
    for candidate in candidates:
        try:
            return ImageFont.truetype(candidate, size=size)
        except OSError:
            continue
    return ImageFont.load_default()


def paste_logo(base: Image.Image, logo: Image.Image, center: tuple[float, float], size: int, angle: float, opacity: float) -> None:
    resized = logo.resize((size, size), Image.Resampling.LANCZOS)
    rotated = resized.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True)
    if opacity < 1:
        alpha = rotated.getchannel("A").point(lambda value: int(value * opacity))
        rotated.putalpha(alpha)
    x = int(center[0] - rotated.width / 2)
    y = int(center[1] - rotated.height / 2)
    base.alpha_composite(rotated, (x, y))


def draw_dashed_line(
    draw: ImageDraw.ImageDraw,
    start: tuple[float, float],
    end: tuple[float, float],
    progress: float,
    alpha: int,
    width: int = 2,
    dash: int = 10,
    gap: int = 7,
) -> None:
    progress = clamp(progress)
    end = (start[0] + (end[0] - start[0]) * progress, start[1] + (end[1] - start[1]) * progress)
    dx = end[0] - start[0]
    dy = end[1] - start[1]
    distance = math.hypot(dx, dy)
    if distance <= 0:
        return
    ux = dx / distance
    uy = dy / distance
    cursor = 0.0
    while cursor < distance:
        segment_end = min(cursor + dash, distance)
        p1 = (start[0] + ux * cursor, start[1] + uy * cursor)
        p2 = (start[0] + ux * segment_end, start[1] + uy * segment_end)
        draw.line([p1, p2], fill=(70, 148, 170, alpha), width=width)
        cursor += dash + gap


def draw_brand_lockup(base: Image.Image, logo: Image.Image, time: float) -> None:
    local_time = time - 7.2
    if local_time <= 0:
        return

    overlay = Image.new("RGBA", base.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    brand_font = load_font(86, bold=True)
    tagline_font = load_tagline_font(36)
    brand_width = draw.textlength(BRAND_NAME, font=brand_font)
    logo_size = 104
    gap = 24
    total_width = logo_size + gap + brand_width
    final_x = (WIDTH - total_width) / 2
    final_y = 252
    final_logo_center = (final_x + logo_size / 2, final_y + logo_size / 2)
    start_logo_center = (WIDTH / 2, HEIGHT / 2)

    logo_reveal = ease_out_cubic(clamp(local_time / 1.2))
    logo_move = ease_in_out_cubic(clamp((local_time - 1.2) / 0.9))
    logo_center = (
        lerp(start_logo_center[0], final_logo_center[0], logo_move),
        lerp(start_logo_center[1], final_logo_center[1], logo_move),
    )
    logo_angle = 360 * logo_reveal
    logo_alpha = logo_reveal
    paste_logo(overlay, logo, logo_center, logo_size, logo_angle, logo_alpha)

    text_progress = ease_out_cubic(clamp((local_time - 2.1) / 1.0))
    if text_progress > 0:
        text_x = final_x + logo_size + gap
        text_y = final_y - 2
        text_layer = Image.new("RGBA", base.size, (0, 0, 0, 0))
        text_draw = ImageDraw.Draw(text_layer)
        text_draw.text((text_x, text_y), BRAND_NAME, font=brand_font, fill=(22, 74, 68, 255))
        crop_width = int((brand_width + 8) * text_progress)
        if crop_width > 0:
            cropped = text_layer.crop((int(text_x), 0, int(text_x + crop_width), HEIGHT))
            overlay.alpha_composite(cropped, (int(text_x), 0))

    tagline_width = draw.textlength(TAGLINE, font=tagline_font)
    tagline_progress = ease_out_cubic(clamp((local_time - 3.2) / 0.9))
    if tagline_progress > 0:
        draw.text(
            ((WIDTH - tagline_width) / 2, final_y + 140),
            TAGLINE,
            font=tagline_font,
            fill=(30, 78, 88, int(255 * tagline_progress)),
        )
    base.alpha_composite(overlay)


def draw_network(
    image: Image.Image,
    logo: Image.Image,
    center: tuple[float, float],
    nodes: list[tuple[float, float, int, float]],
    edges: list[tuple[int, int]],
    time: float,
) -> None:
    expansion = ease_in_out_cubic(clamp((time - 3.8) / 3.0))
    network_opacity = 1.0 - 0.7 * ease_out_cubic(clamp((time - 6.8) / 2.0))
    line_layer = Image.new("RGBA", image.size, (0, 0, 0, 0))
    line_draw = ImageDraw.Draw(line_layer, "RGBA")

    positions = []
    for target_x, target_y, _, delay in nodes:
        duration = max(0.8, 3.0 - delay)
        node_progress = 1.0 if delay == 0 else ease_out_cubic(clamp((time - 3.8 - delay) / duration))
        x = center[0] + (target_x - center[0]) * node_progress
        y = center[1] + (target_y - center[1]) * node_progress
        positions.append((x, y, node_progress))

    for a, b in edges:
        ax, ay, ap = positions[a]
        bx, by, bp = positions[b]
        line_progress = ease_out_cubic(clamp((min(ap, bp) * expansion - 0.05) / 0.95))
        draw_dashed_line(line_draw, (ax, ay), (bx, by), line_progress, int(210 * network_opacity * line_progress), width=2)

    image.alpha_composite(line_layer)

    for index, (target_x, target_y, node_size, delay) in enumerate(nodes):
        duration = max(0.8, 3.0 - delay)
        node_progress = 1.0 if delay == 0 else ease_out_cubic(clamp((time - 3.8 - delay) / duration))
        if node_progress <= 0:
            continue
        x = center[0] + (target_x - center[0]) * node_progress
        y = center[1] + (target_y - center[1]) * node_progress
        scale = 0.5 + 0.5 * node_progress
        size = int(node_size * scale * 0.6)
        opacity = network_opacity * node_progress
        paste_logo(image, logo, (x, y), size, 0, opacity)


def render_tail_frames() -> None:
    if BUILD.exists():
        shutil.rmtree(BUILD)
    FRAMES.mkdir(parents=True)

    logo = Image.open(LOGO).convert("RGBA")
    center = (WIDTH / 2, HEIGHT / 2)
    nodes = [
        (640, 360, 64, 0.00),
        (-68, 72, 48, 0.10), (152, 156, 78, 0.18), (396, -42, 88, 0.25),
        (760, -36, 76, 0.32), (1118, 84, 82, 0.40), (1352, 174, 54, 0.48),
        (18, 392, 96, 0.55), (346, 448, 78, 0.62), (546, 234, 58, 0.70),
        (844, 286, 62, 0.78), (1018, 468, 92, 0.86), (1262, 408, 96, 0.94),
        (-86, 612, 52, 1.02), (232, 736, 58, 1.10), (512, 804, 64, 1.18),
        (742, 614, 74, 1.26), (996, 784, 62, 1.34), (1334, 702, 58, 1.42),
        (132, 648, 90, 1.50), (620, 76, 42, 1.58), (1128, 286, 42, 1.66),
        (-132, 308, 44, 0.72), (72, -64, 50, 0.88), (286, -112, 46, 1.04),
        (566, -136, 48, 1.20), (936, -98, 44, 1.36), (1248, -56, 50, 1.52),
        (1424, 360, 46, 1.68), (1398, 616, 54, 1.84), (1160, 846, 50, 1.96),
        (842, 880, 44, 2.08), (356, 882, 48, 2.20), (-116, 804, 50, 2.32),
    ]
    edges = [
        (0, 1), (0, 2), (0, 3), (0, 4), (0, 8), (0, 10), (0, 11), (0, 16),
        (1, 2), (1, 7), (1, 13), (2, 3), (2, 8), (2, 14), (3, 4), (3, 9),
        (3, 15), (4, 5), (4, 10), (4, 11), (5, 6), (5, 10), (5, 12), (5, 21),
        (6, 12), (6, 18), (7, 8), (7, 13), (7, 19), (8, 9), (8, 14), (8, 16),
        (9, 10), (9, 15), (9, 20), (10, 11), (10, 12), (10, 16), (11, 12),
        (11, 17), (12, 18), (13, 14), (13, 19), (14, 15), (14, 19), (15, 16),
        (15, 17), (16, 17), (16, 20), (17, 18), (18, 21), (20, 21),
        (22, 1), (22, 7), (22, 13), (23, 1), (23, 24), (24, 3), (24, 25),
        (25, 3), (25, 4), (25, 26), (26, 4), (26, 5), (26, 27), (27, 5),
        (27, 6), (28, 6), (28, 12), (28, 29), (29, 12), (29, 18), (30, 18),
        (30, 17), (30, 31), (31, 17), (31, 16), (32, 15), (32, 16), (32, 33),
        (33, 14), (33, 19), (33, 22),
    ]

    for frame in range(TOTAL_FRAMES):
        time = frame / FPS
        image = Image.new("RGBA", (WIDTH, HEIGHT), (255, 255, 255, 255))

        if time < 2.8:
            reveal = ease_out_cubic(clamp(time / 2.5))
            size = int(60 + 330 * reveal)
            opacity = clamp(time / 1.0)
            paste_logo(image, logo, center, size, 360 * reveal, opacity)
        elif time < 3.8:
            shrink = ease_in_out_cubic(clamp((time - 2.8) / 1.0))
            size = int(390 - 352 * shrink)
            paste_logo(image, logo, center, size, 360, 1.0)
        else:
            draw_network(image, logo, center, nodes, edges, time)
            draw_brand_lockup(image, logo, time)

        image.convert("RGB").save(FRAMES / f"frame_{frame:04d}.png", quality=95)


def run(command: list[str]) -> None:
    subprocess.run(command, check=True)


def render_video() -> None:
    render_tail_frames()
    run([
        "ffmpeg",
        "-y",
        "-framerate",
        str(FPS),
        "-i",
        str(FRAMES / "frame_%04d.png"),
        "-c:v",
        "libx264",
        "-crf",
        "18",
        "-preset",
        "medium",
        "-pix_fmt",
        "yuv420p",
        "-r",
        str(FPS),
        str(TAIL_VIDEO),
    ])
    run(["ffmpeg", "-y", "-f", "lavfi", "-i", f"anullsrc=channel_layout=stereo:sample_rate=44100", "-t", str(TAIL_SECONDS), "-c:a", "aac", str(TAIL_AUDIO)])
    run(["ffmpeg", "-y", "-i", str(TAIL_VIDEO), "-i", str(TAIL_AUDIO), "-c:v", "copy", "-c:a", "aac", "-shortest", str(TAIL_AV)])
    run([
        "ffmpeg",
        "-y",
        "-i",
        str(BLACK_HOLE),
        "-vf",
        f"scale={WIDTH}:{HEIGHT},fps={FPS},format=yuv420p",
        "-c:v",
        "libx264",
        "-crf",
        "18",
        "-preset",
        "medium",
        "-c:a",
        "aac",
        "-ar",
        "44100",
        "-ac",
        "2",
        str(INTRO_NORMALIZED),
    ])
    run([
        "ffmpeg",
        "-y",
        "-i",
        str(INTRO_NORMALIZED),
        "-i",
        str(TAIL_AV),
        "-filter_complex",
        "[0:v][1:v]xfade=transition=fade:duration=1:offset=15.93[v];[0:a][1:a]acrossfade=d=1[a]",
        "-map",
        "[v]",
        "-map",
        "[a]",
        "-c:v",
        "libx264",
        "-crf",
        "18",
        "-preset",
        "medium",
        "-pix_fmt",
        "yuv420p",
        "-r",
        str(FPS),
        "-c:a",
        "aac",
        "-ar",
        "44100",
        "-ac",
        "2",
        "-movflags",
        "+faststart",
        str(OUTPUT),
    ])
    print(OUTPUT)


if __name__ == "__main__":
    render_video()
