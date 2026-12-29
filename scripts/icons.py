"""Optional regeneration of the packaged brand icons using Pillow."""
from pathlib import Path
from PIL import Image, ImageDraw
out = Path(__file__).resolve().parents[1] / "extension" / "icons"
out.mkdir(exist_ok=True)
img = Image.new("RGBA", (512,512))
d = ImageDraw.Draw(img)
d.rounded_rectangle((0,0,511,511), 126, "#10483c")
for x,y,c in [(72,172,"#c8fb89"),(204,108,"#ffffff")]:
    d.rounded_rectangle((x,y,x+232,y+232),116,c)
    d.rectangle((x,y+116,x+232,y+232),c)
    d.rounded_rectangle((x+65,y+65,x+167,y+232),51,"#10483c")
    d.rectangle((x+65,y+116,x+167,y+232),"#10483c")
for size in (16,32,48,128):
    img.resize((size,size),Image.Resampling.LANCZOS).save(out/f"{size}.png")
