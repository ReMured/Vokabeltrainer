from PIL import Image, ImageDraw
import os

out_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "vocabscan.ico")
size = 256
img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
draw = ImageDraw.Draw(img)

# Gradient rounded background (indigo -> violet)
mask = Image.new("L", (size, size), 0)
ImageDraw.Draw(mask).rounded_rectangle([8, 8, size - 8, size - 8], radius=56, fill=255)

grad = Image.new("RGBA", (size, size))
px = grad.load()
for y in range(size):
    for x in range(size):
        t = (x + y) / (2.0 * size)
        r = int(79 + (124 - 79) * t)
        g = int(70 + (58 - 70) * t)
        b = int(229 + (237 - 229) * t)
        px[x, y] = (r, g, b, 255)

img.paste(grad, (0, 0), mask)
draw = ImageDraw.Draw(img)

# Flashcard outline
draw.rounded_rectangle([46, 62, 210, 174], radius=16, fill=(255, 255, 255, 42), outline=(255, 255, 255, 255), width=8)
draw.line([(72, 92), (138, 92)], fill=(255, 255, 255, 255), width=10)
draw.line([(72, 118), (184, 118)], fill=(255, 255, 255, 255), width=10)
draw.line([(72, 144), (154, 144)], fill=(255, 255, 255, 255), width=10)

# Emerald check badge
draw.ellipse([142, 138, 222, 218], fill=(16, 185, 129, 255), outline=(255, 255, 255, 255), width=8)
draw.line([(164, 179), (178, 193), (202, 165)], fill=(255, 255, 255, 255), width=9, joint="curve")

img.save(out_path, format="ICO", sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
print("Generated icon:", out_path)
