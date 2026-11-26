"""Convert a reviewed SVG into a standalone, static catalog image."""
import json
import math
import re
import sys
import xml.etree.ElementTree as ET

SVG = 'http://www.w3.org/2000/svg'
XLINK = 'http://www.w3.org/1999/xlink'
XML = 'http://www.w3.org/XML/1998/namespace'
TAGS = set("""
svg g defs symbol use path rect circle ellipse line polyline polygon title desc style
linearGradient radialGradient stop pattern clipPath mask marker filter
feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix
feDiffuseLighting feDisplacementMap feDistantLight feDropShadow feFlood feFuncA
feFuncB feFuncG feFuncR feGaussianBlur feMerge feMergeNode feMorphology feOffset
fePointLight feSpecularLighting feSpotLight feTile feTurbulence
""".split())
UNSAFE = {'script', 'foreignobject', 'image', 'feimage', 'a', 'animate',
          'set', 'animatemotion', 'animatetransform', 'mpath', 'discard'}
FRAGMENT = re.compile(r"#[A-Za-z_][\w.:-]*\Z", re.ASCII)
URL = re.compile(r"url\s*\(\s*(['\"]?)(#[A-Za-z_][\w.:-]*)\1\s*\)", re.I | re.ASCII)
NAME = re.compile(r"[A-Za-z_][\w.-]*\Z", re.ASCII)
NUMBER = r"[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?"

ET.register_namespace('', SVG)
ET.register_namespace('xlink', XLINK)


def element_name(tag):
    if tag.startswith('{'):
        return tuple(tag[1:].split('}', 1))
    return '', tag


def dimensions(root, override):
    view_box = override
    if view_box is None and 'viewBox' in root.attrib:
        view_box = [float(n) for n in re.split(r'[\s,]+', root.attrib['viewBox'].strip())]
    if view_box is not None:
        if (len(view_box) != 4 or not all(math.isfinite(x) for x in view_box)
                or min(view_box[2:]) <= 0):
            raise ValueError('invalid SVG viewBox')
        root.set('viewBox', ' '.join(format(n, '.12g') for n in view_box))
    native_size = []
    unit_scale = {'px': 1, 'in': 96, 'cm': 96 / 2.54, 'mm': 96 / 25.4,
                  'pt': 96 / 72, 'pc': 16}
    for key in ('width', 'height'):
        match = re.fullmatch(f'({NUMBER})(px|in|cm|mm|pt|pc)?', root.get(key, '').strip())
        if match:
            native_size.append(float(match[1]) * unit_scale[match[2] or 'px'])
    size = native_size if len(native_size) == 2 and override is None else (view_box or [])[2:]
    if len(size) != 2 or not all(math.isfinite(n) and 0 < n <= 16384 for n in size):
        raise ValueError('SVG needs a finite width and height or viewBox')
    if view_box is None:
        root.set('viewBox', f'0 0 {size[0]:.12g} {size[1]:.12g}')
    return [max(1, round(n)) for n in size]


def static_value(name, value):
    if name == 'href' and not FRAGMENT.fullmatch(value):
        raise ValueError(f'unsafe SVG reference {value[:80]!r}')
    remainder = URL.sub('', value)
    if re.search(r'url\s*\(|@|\\|/\*|javascript:|data:|https?://|expression\s*\(', remainder, re.I):
        raise ValueError(f'unsafe SVG attribute {name}')


def sanitize(raw, edits):
    raw = re.sub(r'<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1\.1//EN"\s+'
                 r'"http://www\.w3\.org/Graphics/SVG/1\.1/DTD/svg11\.dtd"\s*>',
                 '', raw, count=1)
    if re.search(r'<!\s*(?:DOCTYPE|ENTITY)|<\?\s*(?!xml\s)', raw, re.I):
        raise ValueError('unsafe SVG declaration')
    root = ET.fromstring(raw)
    if element_name(root.tag) not in ((SVG, 'svg'), ('', 'svg')):
        raise ValueError('expected SVG root')

    for element in root.iter():
        namespace, name = element_name(element.tag)
        if name.lower() in UNSAFE:
            raise ValueError(f'unsafe SVG element {name}')
        for key, value in element.attrib.items():
            attr_ns, attr_name = element_name(key)
            if attr_name.lower().startswith('on') or (attr_ns == XML and attr_name == 'base'):
                raise ValueError(f'unsafe SVG attribute {attr_name}')
            if attr_ns in ('', XLINK, SVG) and namespace in ('', SVG):
                static_value(attr_name, value)
    for name in edits.get('removeRootElements', []):
        matches = [child for child in root if element_name(child.tag)[1] == name]
        if len(matches) != 1:
            raise ValueError(f'expected exactly one root {name} to remove')
        root.remove(matches[0])

    for element in root.iter():
        for child in list(element):
            namespace, name = element_name(child.tag)
            if namespace not in ('', SVG) or name == 'metadata':
                element.remove(child)
        namespace, name = element_name(element.tag)
        if namespace not in ('', SVG):
            continue
        if name not in TAGS:
            raise ValueError(f'unsupported SVG element {name}')
        element.tag = f'{{{SVG}}}{name}'
        for key in list(element.attrib):
            namespace, name = element_name(key)
            if namespace not in ('', SVG, XLINK) or not NAME.fullmatch(name):
                del element.attrib[key]
        if name == 'style':
            value = element.text or ''
            static_value('style', value)
            rule = r'\s*\.[a-zA-Z_][\w-]*\s*\{[a-zA-Z0-9_ #,;:.%()+-]*\}'
            if not re.fullmatch(f'(?:{rule})*\s*', value, re.ASCII):
                raise ValueError('unsupported SVG stylesheet')
        elif name not in ('title', 'desc'):
            element.text = None
        element.tail = None
        element.attrib = dict(sorted(element.attrib.items()))

    width, height = dimensions(root, edits.get('svgViewBox'))
    root.set('width', str(width))
    root.set('height', str(height))
    return {'width': width, 'height': height, 'svg': ET.tostring(root, encoding='unicode')}


try:
    print(json.dumps(sanitize(sys.stdin.buffer.read().decode('utf-8-sig'), json.loads(sys.argv[1]))))
except (ET.ParseError, ValueError) as error:
    sys.exit(f'SVG rejected: {error}')
