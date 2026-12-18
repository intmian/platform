"""Library 封面：一张原图 → 原图、2:3 详情图、480 宽预览图。

参数跟着 frontend/src/common/imageCrop.ts 的 prepareLibraryCoverFiles 走（比例、预览宽度、压缩质量）。
只有处理图片时才需要 Pillow，其他命令不依赖它。
"""
from __future__ import annotations

import io
import re
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from library_model import CliError

PREVIEW_WIDTH = 480
DETAIL_QUALITY, PREVIEW_QUALITY = 92, 85
MAX_BYTES = 50 * 1024 * 1024
MIME = {'JPEG': 'image/jpeg', 'MPO': 'image/jpeg', 'PNG': 'image/png', 'WEBP': 'image/webp', 'GIF': 'image/gif', 'AVIF': 'image/avif'}
EXT = {'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif'}
# 有些图床和 CDN 会拒绝 Python 默认的 User-Agent。
BROWSER_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'


def http_get(url: str) -> bytes:
    req = urllib.request.Request(url, headers={'User-Agent': BROWSER_UA, 'Accept': 'image/*,*/*;q=0.8', 'Cache-Control': 'no-cache'})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            data = r.read(MAX_BYTES + 1)
    except (urllib.error.URLError, ValueError, OSError) as e:
        raise CliError(f'下载图片失败 {url}：{e}')
    if len(data) > MAX_BYTES:
        raise CliError('图片超过 50 MB')
    return data


def load_source(src: str) -> tuple[bytes, str]:
    """读本地文件或网络图片，返回 (内容, 不带后缀的文件名)。"""
    if re.match(r'https?://', src, re.I):
        # 路径里的中文要转义，已经转义过的 % 保留。
        url = urllib.parse.quote(src, safe="%/:=&?~#+!$,;'@()*[]")
        return http_get(url), safe_stem(urllib.parse.unquote(urllib.parse.urlsplit(url).path))
    path = Path(src).expanduser()
    if not path.is_file():
        raise CliError(f'找不到图片文件 {src}')
    return path.read_bytes(), safe_stem(path.name)


def safe_stem(name: str) -> str:
    """文件名会直接拼进公开地址，只留安全字符。"""
    return re.sub(r'[^A-Za-z0-9_-]+', '_', Path(name).stem).strip('_')[:60] or 'cover'


def parse_crop(s: str | None) -> tuple[int, int, int, int] | None:
    if not s:
        return None
    m = re.fullmatch(r'\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*', s)
    if not m:
        raise CliError('裁剪区域写成 左,上,宽,高（原图像素），如 100,0,800,1200')
    return tuple(int(v) for v in m.groups())


def crop_rect(width: int, height: int, box: tuple[int, int, int, int] | None = None) -> tuple[int, int, int, int]:
    """在整张图或指定区域里居中取最大的 2:3，返回 (左, 上, 宽, 高)。"""
    x, y, w, h = box or (0, 0, width, height)
    if w < 1 or h < 1 or x + w > width or y + h > height:
        raise CliError(f'裁剪区域超出原图（原图 {width}x{height}）')
    if w * 3 > h * 2:
        cw, ch = max(1, round(h * 2 / 3)), h
    else:
        cw, ch = w, min(h, max(1, round(w * 3 / 2)))
    return x + (w - cw) // 2, y + (h - ch) // 2, cw, ch


def prepare(data: bytes, stem: str, box: tuple[int, int, int, int] | None = None) -> dict:
    """返回 {size, rect, original, detail, preview}，后三个是 (文件名, 类型, 内容)。"""
    try:
        from PIL import Image, ImageOps
    except ImportError:
        raise CliError('处理封面需要 Pillow，先运行：python3 -m pip install --user pillow')
    try:
        image = Image.open(io.BytesIO(data))
        mime = MIME.get(image.format or '')
        image.load()
    except Exception as e:  # Pillow 对坏文件会抛各种异常
        raise CliError(f'不是能识别的图片：{e}')
    if not mime:
        raise CliError(f'不支持 {image.format} 格式，请先转成 JPG、PNG 或 WebP')
    image = ImageOps.exif_transpose(image)  # 手机照片按拍摄方向摆正，浏览器里也是这样
    rect = x, y, w, h = crop_rect(image.width, image.height, box)
    # 转成 JPEG 时透明处会变黑，和浏览器画布一致。
    rgba = image.convert('RGBA').crop((x, y, x + w, y + h))
    flat = Image.alpha_composite(Image.new('RGBA', rgba.size, (0, 0, 0, 255)), rgba).convert('RGB')

    def render(out_w: int, tag: str, kind: str, quality: int) -> tuple[str, str, bytes]:
        size = out_w, max(1, round(out_w * 3 / 2))
        buf = io.BytesIO()
        (rgba if kind == 'image/webp' else flat).resize(size, Image.LANCZOS).save(
            buf, 'WEBP' if kind == 'image/webp' else 'JPEG', quality=quality)
        return f'{stem}_2x3_{tag}_{out_w}w.{EXT[kind]}', kind, buf.getvalue()

    return {
        'size': image.size, 'rect': rect,
        'original': (f'{stem}.{EXT[mime]}', mime, data),
        'detail': render(w, 'detail', 'image/webp' if mime == 'image/webp' else 'image/jpeg', DETAIL_QUALITY),
        'preview': render(min(PREVIEW_WIDTH, w), 'preview', 'image/jpeg', PREVIEW_QUALITY),
    }


def upload(client, file: tuple[str, str, bytes], label: str) -> str:
    """传一张图并从公开地址读回来核对，返回公开地址。"""
    name, mime, data = file
    r = client.post('/misc/r2-presigned-url', {'fileName': name, 'fileType': mime})
    info = r.get('data') or {}
    if r.get('code') != 0 or not info.get('UploadURL') or not info.get('PublicURL'):
        raise CliError(f'{label}：拿不到上传地址（{r.get("msg")}），账号需要 file 权限')
    req = urllib.request.Request(info['UploadURL'], data, {'Content-Type': mime}, method='PUT')
    try:
        urllib.request.urlopen(req, timeout=120).close()
    except (urllib.error.URLError, OSError) as e:
        raise CliError(f'{label}：上传失败（{e}）')
    if http_get(info['PublicURL']) != data:
        raise CliError(f'{label}：传上去的内容和本地不一致 {info["PublicURL"]}')
    return info['PublicURL']


def describe(cover: dict) -> str:
    (w, h), (x, y, cw, ch) = cover['size'], cover['rect']
    sizes = '、'.join(f'{n} {len(cover[k][2]) // 1024} KB' for n, k in (('原图', 'original'), ('详情图', 'detail'), ('预览图', 'preview')))
    return f'封面：原图 {w}x{h}，裁剪 左{x} 上{y} 宽{cw} 高{ch}；{sizes}'


def bind(extra: dict, client, cover: dict, keep_original: bool = False) -> None:
    """三张都传成功才改作品数据；中途失败时作品不变。"""
    original = extra.get('pictureAddress') if keep_original else upload(client, cover['original'], '原图')
    detail = upload(client, cover['detail'], '详情图')
    preview = upload(client, cover['preview'], '预览图')
    extra.update({'pictureAddress': original, 'pictureAddressDetail': detail, 'picturePreview': preview})
