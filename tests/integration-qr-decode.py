"""Independent QR decode check using the optional system libzbar, no network.

Run python3 tests/integration-qr-decode.py. This verifies the actual matrix from
src/qrcode.js, independently of the QR encoder, including UTF-8 token content.
Exit 77 means the optional decoder dependency is unavailable, not a pass.
"""
import ctypes
import ctypes.util
import json
import pathlib
import subprocess
import sys

lib_path = ctypes.util.find_library('zbar')
if not lib_path:
    print('SKIP: optional libzbar is not installed')
    sys.exit(77)
z = ctypes.CDLL(lib_path)
pointer = ctypes.c_void_p
z.zbar_image_scanner_create.restype = pointer
z.zbar_image_create.restype = pointer
z.zbar_image_scanner_set_config.argtypes = [pointer, ctypes.c_int, ctypes.c_int, ctypes.c_int]
z.zbar_image_set_format.argtypes = [pointer, ctypes.c_ulong]
z.zbar_image_set_size.argtypes = [pointer, ctypes.c_uint, ctypes.c_uint]
z.zbar_image_set_data.argtypes = [pointer, pointer, ctypes.c_ulong, pointer]
z.zbar_scan_image.argtypes = [pointer, pointer]
z.zbar_image_first_symbol.argtypes = [pointer]
z.zbar_image_first_symbol.restype = pointer
z.zbar_symbol_get_data.argtypes = [pointer]
z.zbar_symbol_get_data.restype = ctypes.c_char_p
z.zbar_image_destroy.argtypes = [pointer]
z.zbar_image_scanner_destroy.argtypes = [pointer]
root = pathlib.Path(__file__).resolve().parents[1]
urls = [
    'https://club.example/vedettencup/?pair=qa-one-time-token_0123456789',
    'https://club.example/?naam=René&tafel=1',
    'https://user.github.io/vedettencup/index.html?mode=table&pair=' + 'A1b_Cd9-' * 8,
]
for text in urls:
    matrix = json.loads(subprocess.check_output(['node', '-e',
        'process.stdout.write(JSON.stringify(require("./src/qrcode.js").matrix(process.argv[1])))', text], cwd=root))
    quiet, scale = 4, 8
    side = (len(matrix) + 2 * quiet) * scale
    pixels = bytearray([255]) * (side * side)
    for y, row in enumerate(matrix):
        for x, dark in enumerate(row):
            if dark:
                for dy in range(scale):
                    start = ((y + quiet) * scale + dy) * side + (x + quiet) * scale
                    pixels[start:start + scale] = b'\x00' * scale
    buf = ctypes.create_string_buffer(bytes(pixels))
    scanner, image = z.zbar_image_scanner_create(), z.zbar_image_create()
    try:
        z.zbar_image_scanner_set_config(scanner, 0, 0, 1)
        z.zbar_image_set_format(image, 0x30303859)  # FourCC Y800
        z.zbar_image_set_size(image, side, side)
        z.zbar_image_set_data(image, buf, len(pixels), None)
        count = z.zbar_scan_image(scanner, image)
        symbol = z.zbar_image_first_symbol(image)
        assert count >= 1 and symbol, 'QR not readable'
        actual = z.zbar_symbol_get_data(symbol).decode('utf-8')
        assert actual == text, (actual, text)
    finally:
        z.zbar_image_destroy(image)
        z.zbar_image_scanner_destroy(scanner)
print('PASS: 3 offline QR matrices decoded independently; token URLs and UTF-8 exact')
