var lib$1 = {};
var gif = {};
var lib = {};
Object.defineProperty(lib, "__esModule", {
  value: true
});
lib.loop = lib.conditional = lib.parse = void 0;
var parse = function parse2(stream, schema) {
  var result = arguments.length > 2 && arguments[2] !== void 0 ? arguments[2] : {};
  var parent = arguments.length > 3 && arguments[3] !== void 0 ? arguments[3] : result;
  if (Array.isArray(schema)) {
    schema.forEach(function(partSchema) {
      return parse2(stream, partSchema, result, parent);
    });
  } else if (typeof schema === "function") {
    schema(stream, result, parent, parse2);
  } else {
    var key = Object.keys(schema)[0];
    if (Array.isArray(schema[key])) {
      parent[key] = {};
      parse2(stream, schema[key], result, parent[key]);
    } else {
      parent[key] = schema[key](stream, result, parent, parse2);
    }
  }
  return result;
};
lib.parse = parse;
var conditional = function conditional2(schema, conditionFunc) {
  return function(stream, result, parent, parse3) {
    if (conditionFunc(stream, result, parent)) {
      parse3(stream, schema, result, parent);
    }
  };
};
lib.conditional = conditional;
var loop = function loop2(schema, continueFunc) {
  return function(stream, result, parent, parse3) {
    var arr = [];
    var lastStreamPos = stream.pos;
    while (continueFunc(stream, result, parent)) {
      var newParent = {};
      parse3(stream, schema, result, newParent);
      if (stream.pos === lastStreamPos) {
        break;
      }
      lastStreamPos = stream.pos;
      arr.push(newParent);
    }
    return arr;
  };
};
lib.loop = loop;
var uint8 = {};
Object.defineProperty(uint8, "__esModule", {
  value: true
});
uint8.readBits = uint8.readArray = uint8.readUnsigned = uint8.readString = uint8.peekBytes = uint8.readBytes = uint8.peekByte = uint8.readByte = uint8.buildStream = void 0;
var buildStream = function buildStream2(uint8Data) {
  return {
    data: uint8Data,
    pos: 0
  };
};
uint8.buildStream = buildStream;
var readByte = function readByte2() {
  return function(stream) {
    return stream.data[stream.pos++];
  };
};
uint8.readByte = readByte;
var peekByte = function peekByte2() {
  var offset = arguments.length > 0 && arguments[0] !== void 0 ? arguments[0] : 0;
  return function(stream) {
    return stream.data[stream.pos + offset];
  };
};
uint8.peekByte = peekByte;
var readBytes = function readBytes2(length) {
  return function(stream) {
    return stream.data.subarray(stream.pos, stream.pos += length);
  };
};
uint8.readBytes = readBytes;
var peekBytes = function peekBytes2(length) {
  return function(stream) {
    return stream.data.subarray(stream.pos, stream.pos + length);
  };
};
uint8.peekBytes = peekBytes;
var readString = function readString2(length) {
  return function(stream) {
    return Array.from(readBytes(length)(stream)).map(function(value) {
      return String.fromCharCode(value);
    }).join("");
  };
};
uint8.readString = readString;
var readUnsigned = function readUnsigned2(littleEndian) {
  return function(stream) {
    var bytes = readBytes(2)(stream);
    return littleEndian ? (bytes[1] << 8) + bytes[0] : (bytes[0] << 8) + bytes[1];
  };
};
uint8.readUnsigned = readUnsigned;
var readArray = function readArray2(byteSize, totalOrFunc) {
  return function(stream, result, parent) {
    var total = typeof totalOrFunc === "function" ? totalOrFunc(stream, result, parent) : totalOrFunc;
    var parser = readBytes(byteSize);
    var arr = new Array(total);
    for (var i = 0; i < total; i++) {
      arr[i] = parser(stream);
    }
    return arr;
  };
};
uint8.readArray = readArray;
var subBitsTotal = function subBitsTotal2(bits, startIndex, length) {
  var result = 0;
  for (var i = 0; i < length; i++) {
    result += bits[startIndex + i] && Math.pow(2, length - i - 1);
  }
  return result;
};
var readBits = function readBits2(schema) {
  return function(stream) {
    var _byte = readByte()(stream);
    var bits = new Array(8);
    for (var i = 0; i < 8; i++) {
      bits[7 - i] = !!(_byte & 1 << i);
    }
    return Object.keys(schema).reduce(function(res, key) {
      var def = schema[key];
      if (def.length) {
        res[key] = subBitsTotal(bits, def.index, def.length);
      } else {
        res[key] = bits[def.index];
      }
      return res;
    }, {});
  };
};
uint8.readBits = readBits;
(function(exports) {
  Object.defineProperty(exports, "__esModule", {
    value: true
  });
  exports["default"] = void 0;
  var _ = lib;
  var _uint2 = uint8;
  var subBlocksSchema = {
    blocks: function blocks(stream) {
      var terminator = 0;
      var chunks = [];
      var streamSize = stream.data.length;
      var total = 0;
      for (var size = (0, _uint2.readByte)()(stream); size !== terminator; size = (0, _uint2.readByte)()(stream)) {
        if (!size) break;
        if (stream.pos + size >= streamSize) {
          var availableSize = streamSize - stream.pos;
          chunks.push((0, _uint2.readBytes)(availableSize)(stream));
          total += availableSize;
          break;
        }
        chunks.push((0, _uint2.readBytes)(size)(stream));
        total += size;
      }
      var result = new Uint8Array(total);
      var offset = 0;
      for (var i = 0; i < chunks.length; i++) {
        result.set(chunks[i], offset);
        offset += chunks[i].length;
      }
      return result;
    }
  };
  var gceSchema = (0, _.conditional)({
    gce: [{
      codes: (0, _uint2.readBytes)(2)
    }, {
      byteSize: (0, _uint2.readByte)()
    }, {
      extras: (0, _uint2.readBits)({
        future: {
          index: 0,
          length: 3
        },
        disposal: {
          index: 3,
          length: 3
        },
        userInput: {
          index: 6
        },
        transparentColorGiven: {
          index: 7
        }
      })
    }, {
      delay: (0, _uint2.readUnsigned)(true)
    }, {
      transparentColorIndex: (0, _uint2.readByte)()
    }, {
      terminator: (0, _uint2.readByte)()
    }]
  }, function(stream) {
    var codes = (0, _uint2.peekBytes)(2)(stream);
    return codes[0] === 33 && codes[1] === 249;
  });
  var imageSchema = (0, _.conditional)({
    image: [{
      code: (0, _uint2.readByte)()
    }, {
      descriptor: [{
        left: (0, _uint2.readUnsigned)(true)
      }, {
        top: (0, _uint2.readUnsigned)(true)
      }, {
        width: (0, _uint2.readUnsigned)(true)
      }, {
        height: (0, _uint2.readUnsigned)(true)
      }, {
        lct: (0, _uint2.readBits)({
          exists: {
            index: 0
          },
          interlaced: {
            index: 1
          },
          sort: {
            index: 2
          },
          future: {
            index: 3,
            length: 2
          },
          size: {
            index: 5,
            length: 3
          }
        })
      }]
    }, (0, _.conditional)({
      lct: (0, _uint2.readArray)(3, function(stream, result, parent) {
        return Math.pow(2, parent.descriptor.lct.size + 1);
      })
    }, function(stream, result, parent) {
      return parent.descriptor.lct.exists;
    }), {
      data: [{
        minCodeSize: (0, _uint2.readByte)()
      }, subBlocksSchema]
    }]
  }, function(stream) {
    return (0, _uint2.peekByte)()(stream) === 44;
  });
  var textSchema = (0, _.conditional)({
    text: [{
      codes: (0, _uint2.readBytes)(2)
    }, {
      blockSize: (0, _uint2.readByte)()
    }, {
      preData: function preData(stream, result, parent) {
        return (0, _uint2.readBytes)(parent.text.blockSize)(stream);
      }
    }, subBlocksSchema]
  }, function(stream) {
    var codes = (0, _uint2.peekBytes)(2)(stream);
    return codes[0] === 33 && codes[1] === 1;
  });
  var applicationSchema = (0, _.conditional)({
    application: [{
      codes: (0, _uint2.readBytes)(2)
    }, {
      blockSize: (0, _uint2.readByte)()
    }, {
      id: function id(stream, result, parent) {
        return (0, _uint2.readString)(parent.blockSize)(stream);
      }
    }, subBlocksSchema]
  }, function(stream) {
    var codes = (0, _uint2.peekBytes)(2)(stream);
    return codes[0] === 33 && codes[1] === 255;
  });
  var commentSchema = (0, _.conditional)({
    comment: [{
      codes: (0, _uint2.readBytes)(2)
    }, subBlocksSchema]
  }, function(stream) {
    var codes = (0, _uint2.peekBytes)(2)(stream);
    return codes[0] === 33 && codes[1] === 254;
  });
  var schema = [
    {
      header: [{
        signature: (0, _uint2.readString)(3)
      }, {
        version: (0, _uint2.readString)(3)
      }]
    },
    {
      lsd: [{
        width: (0, _uint2.readUnsigned)(true)
      }, {
        height: (0, _uint2.readUnsigned)(true)
      }, {
        gct: (0, _uint2.readBits)({
          exists: {
            index: 0
          },
          resolution: {
            index: 1,
            length: 3
          },
          sort: {
            index: 4
          },
          size: {
            index: 5,
            length: 3
          }
        })
      }, {
        backgroundColorIndex: (0, _uint2.readByte)()
      }, {
        pixelAspectRatio: (0, _uint2.readByte)()
      }]
    },
    (0, _.conditional)({
      gct: (0, _uint2.readArray)(3, function(stream, result) {
        return Math.pow(2, result.lsd.gct.size + 1);
      })
    }, function(stream, result) {
      return result.lsd.gct.exists;
    }),
    // content frames
    {
      frames: (0, _.loop)([gceSchema, applicationSchema, commentSchema, imageSchema, textSchema], function(stream) {
        var nextCode = (0, _uint2.peekByte)()(stream);
        return nextCode === 33 || nextCode === 44;
      })
    }
  ];
  var _default = schema;
  exports["default"] = _default;
})(gif);
var deinterlace$1 = {};
Object.defineProperty(deinterlace$1, "__esModule", {
  value: true
});
deinterlace$1.deinterlace = void 0;
var deinterlace = function deinterlace2(pixels, width) {
  var newPixels = new Array(pixels.length);
  var rows = pixels.length / width;
  var cpRow = function cpRow2(toRow2, fromRow2) {
    var fromPixels = pixels.slice(fromRow2 * width, (fromRow2 + 1) * width);
    newPixels.splice.apply(newPixels, [toRow2 * width, width].concat(fromPixels));
  };
  var offsets = [0, 4, 2, 1];
  var steps = [8, 8, 4, 2];
  var fromRow = 0;
  for (var pass = 0; pass < 4; pass++) {
    for (var toRow = offsets[pass]; toRow < rows; toRow += steps[pass]) {
      cpRow(toRow, fromRow);
      fromRow++;
    }
  }
  return newPixels;
};
deinterlace$1.deinterlace = deinterlace;
var lzw$1 = {};
Object.defineProperty(lzw$1, "__esModule", {
  value: true
});
lzw$1.lzw = void 0;
var lzw = function lzw2(minCodeSize, data, pixelCount) {
  var MAX_STACK_SIZE = 4096;
  var nullCode = -1;
  var npix = pixelCount;
  var available, clear, code_mask, code_size, end_of_information, in_code, old_code, bits, code, i, datum, data_size, first, top, bi, pi;
  var dstPixels = new Array(pixelCount);
  var prefix = new Array(MAX_STACK_SIZE);
  var suffix = new Array(MAX_STACK_SIZE);
  var pixelStack = new Array(MAX_STACK_SIZE + 1);
  data_size = minCodeSize;
  clear = 1 << data_size;
  end_of_information = clear + 1;
  available = clear + 2;
  old_code = nullCode;
  code_size = data_size + 1;
  code_mask = (1 << code_size) - 1;
  for (code = 0; code < clear; code++) {
    prefix[code] = 0;
    suffix[code] = code;
  }
  var datum, bits, first, top, pi, bi;
  datum = bits = first = top = pi = bi = 0;
  for (i = 0; i < npix; ) {
    if (top === 0) {
      if (bits < code_size) {
        datum += data[bi] << bits;
        bits += 8;
        bi++;
        continue;
      }
      code = datum & code_mask;
      datum >>= code_size;
      bits -= code_size;
      if (code > available || code == end_of_information) {
        break;
      }
      if (code == clear) {
        code_size = data_size + 1;
        code_mask = (1 << code_size) - 1;
        available = clear + 2;
        old_code = nullCode;
        continue;
      }
      if (old_code == nullCode) {
        pixelStack[top++] = suffix[code];
        old_code = code;
        first = code;
        continue;
      }
      in_code = code;
      if (code == available) {
        pixelStack[top++] = first;
        code = old_code;
      }
      while (code > clear) {
        pixelStack[top++] = suffix[code];
        code = prefix[code];
      }
      first = suffix[code] & 255;
      pixelStack[top++] = first;
      if (available < MAX_STACK_SIZE) {
        prefix[available] = old_code;
        suffix[available] = first;
        available++;
        if ((available & code_mask) === 0 && available < MAX_STACK_SIZE) {
          code_size++;
          code_mask += available;
        }
      }
      old_code = in_code;
    }
    top--;
    dstPixels[pi++] = pixelStack[top];
    i++;
  }
  for (i = pi; i < npix; i++) {
    dstPixels[i] = 0;
  }
  return dstPixels;
};
lzw$1.lzw = lzw;
Object.defineProperty(lib$1, "__esModule", {
  value: true
});
var decompressFrames_1 = lib$1.decompressFrames = lib$1.decompressFrame = parseGIF_1 = lib$1.parseGIF = void 0;
var _gif = _interopRequireDefault(gif);
var _jsBinarySchemaParser = lib;
var _uint = uint8;
var _deinterlace = deinterlace$1;
var _lzw = lzw$1;
function _interopRequireDefault(obj) {
  return obj && obj.__esModule ? obj : { "default": obj };
}
var parseGIF = function parseGIF2(arrayBuffer) {
  var byteData = new Uint8Array(arrayBuffer);
  return (0, _jsBinarySchemaParser.parse)((0, _uint.buildStream)(byteData), _gif["default"]);
};
var parseGIF_1 = lib$1.parseGIF = parseGIF;
var generatePatch = function generatePatch2(image) {
  var totalPixels = image.pixels.length;
  var patchData = new Uint8ClampedArray(totalPixels * 4);
  for (var i = 0; i < totalPixels; i++) {
    var pos = i * 4;
    var colorIndex = image.pixels[i];
    var color = image.colorTable[colorIndex] || [0, 0, 0];
    patchData[pos] = color[0];
    patchData[pos + 1] = color[1];
    patchData[pos + 2] = color[2];
    patchData[pos + 3] = colorIndex !== image.transparentIndex ? 255 : 0;
  }
  return patchData;
};
var decompressFrame = function decompressFrame2(frame, gct, buildImagePatch) {
  if (!frame.image) {
    console.warn("gif frame does not have associated image.");
    return;
  }
  var image = frame.image;
  var totalPixels = image.descriptor.width * image.descriptor.height;
  var pixels = (0, _lzw.lzw)(image.data.minCodeSize, image.data.blocks, totalPixels);
  if (image.descriptor.lct.interlaced) {
    pixels = (0, _deinterlace.deinterlace)(pixels, image.descriptor.width);
  }
  var resultImage = {
    pixels,
    dims: {
      top: frame.image.descriptor.top,
      left: frame.image.descriptor.left,
      width: frame.image.descriptor.width,
      height: frame.image.descriptor.height
    }
  };
  if (image.descriptor.lct && image.descriptor.lct.exists) {
    resultImage.colorTable = image.lct;
  } else {
    resultImage.colorTable = gct;
  }
  if (frame.gce) {
    resultImage.delay = (frame.gce.delay || 10) * 10;
    resultImage.disposalType = frame.gce.extras.disposal;
    if (frame.gce.extras.transparentColorGiven) {
      resultImage.transparentIndex = frame.gce.transparentColorIndex;
    }
  }
  if (buildImagePatch) {
    resultImage.patch = generatePatch(resultImage);
  }
  return resultImage;
};
lib$1.decompressFrame = decompressFrame;
var decompressFrames = function decompressFrames2(parsedGif, buildImagePatches) {
  return parsedGif.frames.filter(function(f) {
    return f.image;
  }).map(function(f) {
    return decompressFrame(f, parsedGif.gct, buildImagePatches);
  });
};
decompressFrames_1 = lib$1.decompressFrames = decompressFrames;
function dist2(r, g, b, c) {
  const dr = r - c[0];
  const dg = g - c[1];
  const db = b - c[2];
  return dr * dr + dg * dg + db * db;
}
function edgeColors(data, w, h) {
  const pts = [
    [0, 0],
    [w - 1, 0],
    [0, h - 1],
    [w - 1, h - 1],
    [Math.floor(w / 2), 0],
    [Math.floor(w / 2), h - 1],
    [0, Math.floor(h / 2)],
    [w - 1, Math.floor(h / 2)]
  ];
  const result = [];
  for (const [x, y] of pts) {
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    const i = (y * w + x) * 4;
    if (data[i + 3] < 16) continue;
    const c = [data[i], data[i + 1], data[i + 2]];
    if (!result.some((old) => dist2(c[0], c[1], c[2], old) < 24 * 24)) result.push(c);
  }
  return result;
}
function hasExistingTransparency(data) {
  let transparent = 0;
  const threshold = Math.max(1, Math.floor(data.length / 4 / 200));
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 250 && ++transparent > threshold) return true;
  }
  return false;
}
function buildBackgroundMask(data, w, h, tolerance, colors) {
  const mask = new Uint8Array(w * h);
  const tol2 = tolerance * tolerance;
  const queue = [];
  const isBackground = (idx) => {
    const i = idx * 4;
    if (data[i + 3] < 16) return true;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    return colors.some((c) => dist2(r, g, b, c) <= tol2);
  };
  const push = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const idx = y * w + x;
    if (mask[idx] || !isBackground(idx)) return;
    mask[idx] = 1;
    queue.push(idx);
  };
  for (let x = 0; x < w; x++) {
    push(x, 0);
    push(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    push(0, y);
    push(w - 1, y);
  }
  let head = 0;
  while (head < queue.length) {
    const idx = queue[head++];
    const x = idx % w;
    const y = (idx - x) / w;
    push(x - 1, y);
    push(x + 1, y);
    push(x, y - 1);
    push(x, y + 1);
  }
  return mask;
}
function dilate(mask, w, h, r) {
  const out = new Uint8Array(mask.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      for (let dy = -r; dy <= r; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -r; dx <= r; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          out[ny * w + nx] = 1;
        }
      }
    }
  }
  return out;
}
function removeSolidBackground(src, w, h, tolerance = 45) {
  const data = new Uint8ClampedArray(src);
  if (hasExistingTransparency(src)) return { data, removedPixels: 0 };
  const colors = edgeColors(src, w, h);
  if (colors.length === 0) return { data, removedPixels: 0 };
  const mask = buildBackgroundMask(src, w, h, tolerance, colors);
  let removedPixels = 0;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    data[i * 4 + 3] = 0;
    removedPixels++;
  }
  if (removedPixels === 0) return { data, removedPixels };
  const near = dilate(mask, w, h, 2);
  const alpha = new Uint8Array(w * h);
  for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];
  const t0 = tolerance * 0.5;
  const t1 = tolerance * 1.15;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (mask[idx] || !near[idx]) continue;
      const i = idx * 4;
      let best = Infinity;
      for (const c of colors) best = Math.min(best, dist2(data[i], data[i + 1], data[i + 2], c));
      const d = Math.sqrt(best);
      if (d >= t1) continue;
      const a = d <= t0 ? 0 : Math.round(255 * (d - t0) / (t1 - t0));
      data[i + 3] = Math.min(data[i + 3], a);
      alpha[idx] = data[i + 3];
    }
  }
  const feathered = new Uint8ClampedArray(data);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (alpha[idx] === 255 && !near[idx]) continue;
      let sum = 0;
      let count = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          sum += alpha[ny * w + nx];
          count++;
        }
      }
      const avg = count ? sum / count : alpha[idx];
      feathered[idx * 4 + 3] = Math.round(alpha[idx] * 0.7 + avg * 0.3);
    }
  }
  const out = new Uint8ClampedArray(feathered);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const a = feathered[idx * 4 + 3];
      if (a === 0 || a >= 250) continue;
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let count = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          const ni = (ny * w + nx) * 4;
          if (feathered[ni + 3] < 250) continue;
          sr += feathered[ni];
          sg += feathered[ni + 1];
          sb += feathered[ni + 2];
          count++;
        }
      }
      if (!count) continue;
      const i = idx * 4;
      out[i] = Math.round(feathered[i] * 0.35 + sr / count * 0.65);
      out[i + 1] = Math.round(feathered[i + 1] * 0.35 + sg / count * 0.65);
      out[i + 2] = Math.round(feathered[i + 2] * 0.35 + sb / count * 0.65);
    }
  }
  return { data: out, removedPixels };
}
var X = { trailer: 59 };
function F(t = 256) {
  let e = 0, s = new Uint8Array(t);
  return { get buffer() {
    return s.buffer;
  }, reset() {
    e = 0;
  }, bytesView() {
    return s.subarray(0, e);
  }, bytes() {
    return s.slice(0, e);
  }, writeByte(r) {
    n(e + 1), s[e] = r, e++;
  }, writeBytes(r, o = 0, i = r.length) {
    n(e + i);
    for (let c = 0; c < i; c++) s[e++] = r[c + o];
  }, writeBytesView(r, o = 0, i = r.byteLength) {
    n(e + i), s.set(r.subarray(o, o + i), e), e += i;
  } };
  function n(r) {
    var o = s.length;
    if (o >= r) return;
    var i = 1024 * 1024;
    r = Math.max(r, o * (o < i ? 2 : 1.125) >>> 0), o != 0 && (r = Math.max(r, 256));
    let c = s;
    s = new Uint8Array(r), e > 0 && s.set(c.subarray(0, e), 0);
  }
}
var O = 12, J = 5003, lt = [0, 1, 3, 7, 15, 31, 63, 127, 255, 511, 1023, 2047, 4095, 8191, 16383, 32767, 65535];
function at(t, e, s, n, r = F(512), o = new Uint8Array(256), i = new Int32Array(J), c = new Int32Array(J)) {
  let x = i.length, a = Math.max(2, n);
  o.fill(0), c.fill(0), i.fill(-1);
  let l = 0, f = 0, g = a + 1, h = g, b = false, w = h, _ = (1 << w) - 1, u = 1 << g - 1, k = u + 1, B = u + 2, p = 0, A = s[0], z = 0;
  for (let y = x; y < 65536; y *= 2) ++z;
  z = 8 - z, r.writeByte(a), I(u);
  let d = s.length;
  for (let y = 1; y < d; y++) {
    t: {
      let m = s[y], v = (m << O) + A, M = m << z ^ A;
      if (i[M] === v) {
        A = c[M];
        break t;
      }
      let V = M === 0 ? 1 : x - M;
      for (; i[M] >= 0; ) if (M -= V, M < 0 && (M += x), i[M] === v) {
        A = c[M];
        break t;
      }
      I(A), A = m, B < 1 << O ? (c[M] = B++, i[M] = v) : (i.fill(-1), B = u + 2, b = true, I(u));
    }
  }
  return I(A), I(k), r.writeByte(0), r.bytesView();
  function I(y) {
    for (l &= lt[f], f > 0 ? l |= y << f : l = y, f += w; f >= 8; ) o[p++] = l & 255, p >= 254 && (r.writeByte(p), r.writeBytesView(o, 0, p), p = 0), l >>= 8, f -= 8;
    if ((B > _ || b) && (b ? (w = h, _ = (1 << w) - 1, b = false) : (++w, _ = w === O ? 1 << w : (1 << w) - 1)), y == k) {
      for (; f > 0; ) o[p++] = l & 255, p >= 254 && (r.writeByte(p), r.writeBytesView(o, 0, p), p = 0), l >>= 8, f -= 8;
      p > 0 && (r.writeByte(p), r.writeBytesView(o, 0, p), p = 0);
    }
  }
}
var $ = at;
function D(t, e, s) {
  return t << 8 & 63488 | e << 2 & 992 | s >> 3;
}
function G(t, e, s, n) {
  return t >> 4 | e & 240 | (s & 240) << 4 | (n & 240) << 8;
}
function j(t, e, s) {
  return t >> 4 << 8 | e & 240 | s >> 4;
}
function R(t, e, s) {
  return t < e ? e : t > s ? s : t;
}
function T(t) {
  return t * t;
}
function tt(t, e, s) {
  var n = 0, r = 1e100;
  let o = t[e], i = o.cnt;
  o.ac;
  let x = o.rc, a = o.gc, l = o.bc;
  for (var f = o.fw; f != 0; f = t[f].fw) {
    let h = t[f], b = h.cnt, w = i * b / (i + b);
    if (!(w >= r)) {
      var g = 0;
      g += w * T(h.rc - x), !(g >= r) && (g += w * T(h.gc - a), !(g >= r) && (g += w * T(h.bc - l), !(g >= r) && (r = g, n = f)));
    }
  }
  o.err = r, o.nn = n;
}
function Q() {
  return { ac: 0, rc: 0, gc: 0, bc: 0, cnt: 0, nn: 0, fw: 0, bk: 0, tm: 0, mtm: 0, err: 0 };
}
function ut(t, e) {
  let s = e === "rgb444" ? 4096 : 65536, n = new Array(s), r = t.length;
  if (e === "rgba4444") for (let o = 0; o < r; ++o) {
    let i = t[o], c = i >> 24 & 255, x = i >> 16 & 255, a = i >> 8 & 255, l = i & 255, f = G(l, a, x, c), g = f in n ? n[f] : n[f] = Q();
    g.rc += l, g.gc += a, g.bc += x, g.ac += c, g.cnt++;
  }
  else if (e === "rgb444") for (let o = 0; o < r; ++o) {
    let i = t[o], c = i >> 16 & 255, x = i >> 8 & 255, a = i & 255, l = j(a, x, c), f = l in n ? n[l] : n[l] = Q();
    f.rc += a, f.gc += x, f.bc += c, f.cnt++;
  }
  else for (let o = 0; o < r; ++o) {
    let i = t[o], c = i >> 16 & 255, x = i >> 8 & 255, a = i & 255, l = D(a, x, c), f = l in n ? n[l] : n[l] = Q();
    f.rc += a, f.gc += x, f.bc += c, f.cnt++;
  }
  return n;
}
function H(t, e, s = {}) {
  let { format: n = "rgb565", clearAlpha: r = true, clearAlphaColor: o = 0, clearAlphaThreshold: i = 0, oneBitAlpha: c = false } = s;
  if (!t || !t.buffer) throw new Error("quantize() expected RGBA Uint8Array data");
  if (!(t instanceof Uint8Array) && !(t instanceof Uint8ClampedArray)) throw new Error("quantize() expected RGBA Uint8Array data");
  let x = new Uint32Array(t.buffer), a = s.useSqrt !== false, l = n === "rgba4444", f = ut(x, n), g = f.length, h = g - 1, b = new Uint32Array(g + 1);
  for (var w = 0, u = 0; u < g; ++u) {
    let C = f[u];
    if (C != null) {
      var _ = 1 / C.cnt;
      l && (C.ac *= _), C.rc *= _, C.gc *= _, C.bc *= _, f[w++] = C;
    }
  }
  T(e) / w < 0.022 && (a = false);
  for (var u = 0; u < w - 1; ++u) f[u].fw = u + 1, f[u + 1].bk = u, a && (f[u].cnt = Math.sqrt(f[u].cnt));
  a && (f[u].cnt = Math.sqrt(f[u].cnt));
  var k, B, p;
  for (u = 0; u < w; ++u) {
    tt(f, u);
    var A = f[u].err;
    for (B = ++b[0]; B > 1 && (p = B >> 1, !(f[k = b[p]].err <= A)); B = p) b[B] = k;
    b[B] = u;
  }
  var z = w - e;
  for (u = 0; u < z; ) {
    for (var d; ; ) {
      var I = b[1];
      if (d = f[I], d.tm >= d.mtm && f[d.nn].mtm <= d.tm) break;
      d.mtm == h ? I = b[1] = b[b[0]--] : (tt(f, I), d.tm = u);
      var A = f[I].err;
      for (B = 1; (p = B + B) <= b[0] && (p < b[0] && f[b[p]].err > f[b[p + 1]].err && p++, !(A <= f[k = b[p]].err)); B = p) b[B] = k;
      b[B] = I;
    }
    var y = f[d.nn], m = d.cnt, v = y.cnt, _ = 1 / (m + v);
    l && (d.ac = _ * (m * d.ac + v * y.ac)), d.rc = _ * (m * d.rc + v * y.rc), d.gc = _ * (m * d.gc + v * y.gc), d.bc = _ * (m * d.bc + v * y.bc), d.cnt += y.cnt, d.mtm = ++u, f[y.bk].fw = y.fw, f[y.fw].bk = y.bk, y.mtm = h;
  }
  let M = [];
  var V = 0;
  for (u = 0; ; ++V) {
    let L = R(Math.round(f[u].rc), 0, 255), C = R(Math.round(f[u].gc), 0, 255), Y = R(Math.round(f[u].bc), 0, 255), E = 255;
    if (l) {
      if (E = R(Math.round(f[u].ac), 0, 255), c) {
        let st = typeof c == "number" ? c : 127;
        E = E <= st ? 0 : 255;
      }
      r && E <= i && (L = C = Y = o, E = 0);
    }
    let K = l ? [L, C, Y, E] : [L, C, Y];
    if (xt(M, K) || M.push(K), (u = f[u].fw) == 0) break;
  }
  return M;
}
function xt(t, e) {
  for (let s = 0; s < t.length; s++) {
    let n = t[s], r = n[0] === e[0] && n[1] === e[1] && n[2] === e[2], o = n.length >= 4 && e.length >= 4 ? n[3] === e[3] : true;
    if (r && o) return true;
  }
  return false;
}
function nt(t, e, s = "rgb565") {
  if (!t || !t.buffer) throw new Error("quantize() expected RGBA Uint8Array data");
  if (!(t instanceof Uint8Array) && !(t instanceof Uint8ClampedArray)) throw new Error("quantize() expected RGBA Uint8Array data");
  if (e.length > 256) throw new Error("applyPalette() only works with 256 colors or less");
  let n = new Uint32Array(t.buffer), r = n.length, o = s === "rgb444" ? 4096 : 65536, i = new Uint8Array(r), c = new Array(o);
  if (s === "rgba4444") for (let a = 0; a < r; a++) {
    let l = n[a], f = l >> 24 & 255, g = l >> 16 & 255, h = l >> 8 & 255, b = l & 255, w = G(b, h, g, f), _ = w in c ? c[w] : c[w] = gt(b, h, g, f, e);
    i[a] = _;
  }
  else {
    let a = s === "rgb444" ? j : D;
    for (let l = 0; l < r; l++) {
      let f = n[l], g = f >> 16 & 255, h = f >> 8 & 255, b = f & 255, w = a(b, h, g), _ = w in c ? c[w] : c[w] = bt(b, h, g, e);
      i[l] = _;
    }
  }
  return i;
}
function gt(t, e, s, n, r) {
  let o = 0, i = 1e100;
  for (let c = 0; c < r.length; c++) {
    let x = r[c], a = x[3], l = q(a - n);
    if (l > i) continue;
    let f = x[0];
    if (l += q(f - t), l > i) continue;
    let g = x[1];
    if (l += q(g - e), l > i) continue;
    let h = x[2];
    l += q(h - s), !(l > i) && (i = l, o = c);
  }
  return o;
}
function bt(t, e, s, n) {
  let r = 0, o = 1e100;
  for (let i = 0; i < n.length; i++) {
    let c = n[i], x = c[0], a = q(x - t);
    if (a > o) continue;
    let l = c[1];
    if (a += q(l - e), a > o) continue;
    let f = c[2];
    a += q(f - s), !(a > o) && (o = a, r = i);
  }
  return r;
}
function q(t) {
  return t * t;
}
function ct(t = {}) {
  let { initialCapacity: e = 4096, auto: s = true } = t, n = F(e), r = 5003, o = new Uint8Array(256), i = new Int32Array(r), c = new Int32Array(r), x = false;
  return { reset() {
    n.reset(), x = false;
  }, finish() {
    n.writeByte(X.trailer);
  }, bytes() {
    return n.bytes();
  }, bytesView() {
    return n.bytesView();
  }, get buffer() {
    return n.buffer;
  }, get stream() {
    return n;
  }, writeHeader: a, writeFrame(l, f, g, h = {}) {
    let { transparent: b = false, transparentIndex: w = 0, delay: _ = 0, palette: u = null, repeat: k = 0, colorDepth: B = 8, dispose: p = -1 } = h, A = false;
    if (s ? x || (A = true, a(), x = true) : A = Boolean(h.first), f = Math.max(0, Math.floor(f)), g = Math.max(0, Math.floor(g)), A) {
      if (!u) throw new Error("First frame must include a { palette } option");
      pt(n, f, g, u, B), it(n, u), k >= 0 && dt(n, k);
    }
    let z = Math.round(_ / 10);
    wt(n, p, z, b, w);
    let d = Boolean(u) && !A;
    ht(n, f, g, d ? u : null), d && it(n, u), yt(n, l, f, g, B, o, i, c);
  } };
  function a() {
    ft(n, "GIF89a");
  }
}
function wt(t, e, s, n, r) {
  t.writeByte(33), t.writeByte(249), t.writeByte(4), r < 0 && (r = 0, n = false);
  var o, i;
  n ? (o = 1, i = 2) : (o = 0, i = 0), e >= 0 && (i = e & 7), i <<= 2;
  let c = 0;
  t.writeByte(0 | i | c | o), S(t, s), t.writeByte(r || 0), t.writeByte(0);
}
function pt(t, e, s, n, r = 8) {
  let o = 1, i = 0, c = Z(n.length) - 1, x = o << 7 | r - 1 << 4 | i << 3 | c, a = 0, l = 0;
  S(t, e), S(t, s), t.writeBytes([x, a, l]);
}
function dt(t, e) {
  t.writeByte(33), t.writeByte(255), t.writeByte(11), ft(t, "NETSCAPE2.0"), t.writeByte(3), t.writeByte(1), S(t, e), t.writeByte(0);
}
function it(t, e) {
  let s = 1 << Z(e.length);
  for (let n = 0; n < s; n++) {
    let r = [0, 0, 0];
    n < e.length && (r = e[n]), t.writeByte(r[0]), t.writeByte(r[1]), t.writeByte(r[2]);
  }
}
function ht(t, e, s, n) {
  if (t.writeByte(44), S(t, 0), S(t, 0), S(t, e), S(t, s), n) {
    let r = 0, o = 0, i = Z(n.length) - 1;
    t.writeByte(128 | r | o | 0 | i);
  } else t.writeByte(0);
}
function yt(t, e, s, n, r = 8, o, i, c) {
  $(s, n, e, r, t, o, i, c);
}
function S(t, e) {
  t.writeByte(e & 255), t.writeByte(e >> 8 & 255);
}
function ft(t, e) {
  for (var s = 0; s < e.length; s++) t.writeByte(e.charCodeAt(s));
}
function Z(t) {
  return Math.max(Math.ceil(Math.log2(t)), 1);
}
function drawPatch(canvas, width, height, frame) {
  const { left, top, width: pw, height: ph } = frame.dims;
  for (let y = 0; y < ph; y++) {
    const dy = top + y;
    if (dy < 0 || dy >= height) continue;
    for (let x = 0; x < pw; x++) {
      const dx = left + x;
      if (dx < 0 || dx >= width) continue;
      const si = (y * pw + x) * 4;
      if (frame.patch[si + 3] === 0) continue;
      const di = (dy * width + dx) * 4;
      canvas[di] = frame.patch[si];
      canvas[di + 1] = frame.patch[si + 1];
      canvas[di + 2] = frame.patch[si + 2];
      canvas[di + 3] = frame.patch[si + 3];
    }
  }
}
function clearRect(canvas, width, height, dims) {
  for (let y = dims.top; y < dims.top + dims.height; y++) {
    if (y < 0 || y >= height) continue;
    for (let x = dims.left; x < dims.left + dims.width; x++) {
      if (x < 0 || x >= width) continue;
      const i = (y * width + x) * 4;
      canvas[i] = 0;
      canvas[i + 1] = 0;
      canvas[i + 2] = 0;
      canvas[i + 3] = 0;
    }
  }
}
function compositeGif(gif2, frames) {
  const width = gif2.lsd.width;
  const height = gif2.lsd.height;
  const canvas = new Uint8ClampedArray(width * height * 4);
  const outputs = [];
  let previousDisposal = 0;
  let previousDims = null;
  let snapshot = null;
  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i];
    if (i > 0) {
      if (previousDisposal === 2) {
        if (previousDims) clearRect(canvas, width, height, previousDims);
        else canvas.fill(0);
      } else if (previousDisposal === 3 && snapshot) {
        canvas.set(snapshot);
      }
    }
    if (frame.disposalType === 3) snapshot = new Uint8ClampedArray(canvas);
    drawPatch(canvas, width, height, frame);
    outputs.push(new Uint8ClampedArray(canvas));
    previousDisposal = frame.disposalType;
    previousDims = frame.dims;
  }
  return {
    frames: outputs,
    delays: frames.map((f) => f.delay || 100),
    width,
    height
  };
}
function encodeGif(frames, delays, width, height) {
  const gif2 = ct();
  for (let i = 0; i < frames.length; i++) {
    const palette = H(frames[i], 256, {
      format: "rgba4444",
      oneBitAlpha: true,
      clearAlpha: true
    });
    const index = nt(frames[i], palette, "rgba4444");
    const transparentIndex = palette.findIndex((c) => c.length > 3 && c[3] === 0);
    gif2.writeFrame(index, width, height, {
      palette,
      delay: delays[i] ?? 100,
      repeat: 0,
      dispose: 2,
      transparent: transparentIndex >= 0,
      transparentIndex: Math.max(0, transparentIndex)
    });
  }
  gif2.finish();
  return gif2.bytes();
}
let modal = null;
let originalImg;
let processedImg;
let nameInput;
let toleranceInput;
let toleranceValue;
let noteEl;
let statusEl;
let saveBtn;
let cancelBtn;
let state = null;
let previewToken = 0;
function ensureModal() {
  if (modal) return;
  modal = document.createElement("div");
  modal.className = "import-overlay";
  modal.innerHTML = `
    <div class="import-panel">
      <div class="import-head">
        <h2>导入形象 · 去除背景</h2>
        <p class="import-hint">仅处理纯色/近似纯色背景，从边缘洪水填充；已有透明底的图会原样保留。</p>
      </div>
      <div class="import-previews">
        <figure><figcaption>原图</figcaption><div class="checker"><img class="import-original" alt="原图预览"></div></figure>
        <figure><figcaption>去背景后</figcaption><div class="checker"><img class="import-processed" alt="去背景预览"></div></figure>
      </div>
      <label class="import-row">
        <span>名字</span>
        <input class="import-name" type="text" maxlength="40" />
      </label>
      <label class="import-row">
        <span>背景容差 <b class="import-tol-value">45</b></span>
        <input class="import-tolerance" type="range" min="10" max="120" step="5" value="45" />
      </label>
      <p class="import-note"></p>
      <p class="import-status"></p>
      <div class="import-actions">
        <button class="import-cancel" type="button">取消</button>
        <button class="import-save" type="button">保存为桌宠</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  originalImg = modal.querySelector(".import-original");
  processedImg = modal.querySelector(".import-processed");
  nameInput = modal.querySelector(".import-name");
  toleranceInput = modal.querySelector(".import-tolerance");
  toleranceValue = modal.querySelector(".import-tol-value");
  noteEl = modal.querySelector(".import-note");
  statusEl = modal.querySelector(".import-status");
  saveBtn = modal.querySelector(".import-save");
  cancelBtn = modal.querySelector(".import-cancel");
  let debounce;
  toleranceInput.addEventListener("input", () => {
    toleranceValue.textContent = toleranceInput.value;
    window.clearTimeout(debounce);
    debounce = window.setTimeout(() => void updatePreview(), 180);
  });
  cancelBtn.addEventListener("click", closeImporter);
  saveBtn.addEventListener("click", () => void save());
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeImporter();
  });
}
function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img2 = new Image();
    img2.onload = () => resolve(img2);
    img2.onerror = () => reject(new Error("图片解码失败"));
    img2.src = url;
  });
}
function dataUrlToArrayBuffer(url) {
  const base64 = url.slice(url.indexOf(",") + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}
function bytesToDataUrl(bytes, mime) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 32768) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}
function scaledSize(w, h, max) {
  const ratio = Math.min(1, max / Math.max(w, h));
  return [Math.max(1, Math.round(w * ratio)), Math.max(1, Math.round(h * ratio))];
}
async function processStill(url, tolerance) {
  const img2 = await loadImage(url);
  const [w, h] = scaledSize(img2.naturalWidth, img2.naturalHeight, 1024);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img2, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h);
  const result = removeSolidBackground(imageData.data, w, h, tolerance);
  ctx.putImageData(toImageData(result.data, w, h), 0, 0);
  const note = result.removedPixels > 0 ? `已去除 ${result.removedPixels.toLocaleString()} 个边缘连通背景像素；边缘做了 alpha 羽化与去色边。` : "未检测到可去除的纯色背景（可能已是透明底，或背景不是纯色），已原样保留。";
  return { outputUrl: canvas.toDataURL("image/png"), note, width: w, height: h };
}
function toImageData(data, w, h) {
  const copy = new Uint8ClampedArray(new ArrayBuffer(data.length));
  copy.set(data);
  return new ImageData(copy, w, h);
}
function cornersTransparent(frame, w, h) {
  const indices = [0, (w - 1) * 4, (h - 1) * w * 4, (h - 1) * w * 4 + (w - 1) * 4];
  return indices.some((i) => frame[i + 3] < 250);
}
async function processGif(url, tolerance) {
  const gif2 = parseGIF_1(dataUrlToArrayBuffer(url));
  const allFrames = decompressFrames_1(gif2, true);
  if (!allFrames.length) throw new Error("GIF 里没有可读帧");
  const MAX_FRAMES = 120;
  const frames = allFrames.slice(0, MAX_FRAMES);
  const composited = compositeGif(gif2, frames);
  const [w, h] = scaledSize(composited.width, composited.height, 512);
  const scaled = [];
  for (const frame of composited.frames) {
    const src = document.createElement("canvas");
    src.width = composited.width;
    src.height = composited.height;
    src.getContext("2d").putImageData(
      toImageData(frame, composited.width, composited.height),
      0,
      0
    );
    const dst = document.createElement("canvas");
    dst.width = w;
    dst.height = h;
    const ctx = dst.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(src, 0, 0, w, h);
    scaled.push(ctx.getImageData(0, 0, w, h).data);
  }
  const alreadyTransparent = cornersTransparent(scaled[0], w, h);
  const processed = alreadyTransparent ? scaled : scaled.map((frame) => removeSolidBackground(frame, w, h, tolerance).data);
  const bytes = encodeGif(processed, composited.delays.slice(0, frames.length), w, h);
  let note = `逐帧去背景并重新编码，保留 ${frames.length} 帧动画（最大边缩到 ${w}px）。`;
  if (alreadyTransparent) note = "原 GIF 已有透明背景，逐帧保留，不重复去背景。";
  if (allFrames.length > MAX_FRAMES) note += ` 原图 ${allFrames.length} 帧，已截取前 ${MAX_FRAMES} 帧。`;
  return { outputUrl: bytesToDataUrl(bytes, "image/gif"), note, width: w, height: h };
}
async function updatePreview() {
  if (!state) return;
  const token = ++previewToken;
  const tolerance = Number(toleranceInput.value);
  statusEl.textContent = "处理中…";
  saveBtn.disabled = true;
  try {
    const result = state.mode === "gif" ? await processGif(state.originalUrl, tolerance) : await processStill(state.originalUrl, tolerance);
    if (token !== previewToken) return;
    state.outputUrl = result.outputUrl;
    state.note = result.note;
    state.width = result.width;
    state.height = result.height;
    processedImg.src = result.outputUrl;
    noteEl.textContent = result.note;
    statusEl.textContent = `${result.width} × ${result.height}`;
  } catch (e) {
    if (token !== previewToken) return;
    statusEl.textContent = `处理失败：${e instanceof Error ? e.message : String(e)}`;
  } finally {
    if (token === previewToken) saveBtn.disabled = false;
  }
}
function openImporter(dataUrl, fileName) {
  ensureModal();
  const mode = /^data:image\/gif/i.test(dataUrl) || /\.gif$/i.test(fileName) ? "gif" : "still";
  state = {
    originalUrl: dataUrl,
    fileName,
    mode,
    outputUrl: "",
    note: "",
    width: 0,
    height: 0
  };
  originalImg.src = dataUrl;
  processedImg.removeAttribute("src");
  nameInput.value = fileName.replace(/\.[^.]+$/, "").slice(0, 40) || "导入形象";
  toleranceInput.value = "45";
  toleranceValue.textContent = "45";
  noteEl.textContent = mode === "gif" ? "GIF 会逐帧去背景后重新编码。" : "";
  statusEl.textContent = "";
  modal.style.display = "flex";
  window.petApi.setModalSize(true);
  void updatePreview();
}
function openImporterFromFile(file) {
  const reader = new FileReader();
  reader.onload = () => openImporter(String(reader.result), file.name);
  reader.onerror = () => window.alert("读取文件失败");
  reader.readAsDataURL(file);
}
function closeImporter() {
  previewToken++;
  modal.style.display = "none";
  window.petApi.setModalSize(false);
  state = null;
}
async function save() {
  if (!state || !state.outputUrl) return;
  saveBtn.disabled = true;
  statusEl.textContent = "保存中…";
  try {
    const payload = {
      dataUrl: state.outputUrl,
      name: nameInput.value.trim() || "导入形象",
      fileName: state.fileName,
      license: "本地导入，版权由用户自行确认",
      source: `local:${state.fileName}`
    };
    const result = await window.petApi.importPet(payload);
    if (!result.ok || !result.runtime) throw new Error(result.error ?? "导入失败");
    const runtime2 = result.runtime;
    closeImporter();
    window.dispatchEvent(new CustomEvent("pet:runtime", { detail: runtime2 }));
  } catch (e) {
    statusEl.textContent = `保存失败：${e instanceof Error ? e.message : String(e)}`;
    saveBtn.disabled = false;
  }
}
const root = document.getElementById("pet-root");
const api = window.petApi;
let runtime = null;
let currentState = "idle";
let clickAnimating = false;
let hovering = false;
let noticeActive = false;
let noticeTimer = null;
const noticeQueue = [];
const HOVER_ACTIONS = [
  { state: "tool", cls: "act-hop", ms: 720 },
  { state: "idle", cls: "act-squish", ms: 560 },
  { state: "thinking", cls: "act-tilt", ms: 760 },
  { state: "idle", cls: "act-spin", ms: 820 },
  { state: "error", cls: "act-shake", ms: 520 },
  { state: "done", cls: "act-cheer", ms: 880 }
];
const WB_BUBBLE = {
  ready: "我是叮咚鸡，workbuddy已准备好",
  running: "我是叮咚鸡，workbuddy随时等候您的任务",
  missing: "我是叮咚鸡，workbuddy不在，我好寂寞啊~~~"
};
const img = document.createElement("img");
img.className = "pet-img";
img.alt = "桌宠";
img.draggable = false;
img.addEventListener("error", () => {
  const fallback = runtime?.imageUrls.default;
  if (fallback && img.src !== fallback) {
    console.warn("[hy-pet] 动作图加载失败，回退主立绘", img.src);
    img.src = fallback;
  } else {
    console.error("[hy-pet] 桌宠图片加载失败", img.src);
  }
});
root.appendChild(img);
const bubble = document.createElement("div");
bubble.className = "pet-bubble";
root.appendChild(bubble);
function render() {
  if (!runtime) return;
  const urls = runtime.imageUrls;
  root.style.opacity = String(runtime.settings.appearance.opacity);
  if (!clickAnimating) {
    const src = urls[currentState] ?? urls.default;
    if (src && img.src !== src) img.src = src;
  }
  if (!hovering && !clickAnimating && !noticeActive) {
    bubble.textContent = bubbleText(currentState);
    bubble.classList.toggle("show", currentState !== "idle");
  }
}
const EXTERNAL_BUBBLE_MAX_SCALE = 0.7;
function showHoverBubble() {
  if (noticeActive) return;
  void api.getWorkBuddyStatus().then((status) => {
    if (!hovering || noticeActive) return;
    const text = WB_BUBBLE[status] ?? WB_BUBBLE.ready;
    const small = (runtime?.settings.appearance.scale ?? 1) <= EXTERNAL_BUBBLE_MAX_SCALE;
    if (small) {
      bubble.classList.remove("show");
      void api.showExternalBubble(text);
    } else {
      void api.hideExternalBubble();
      bubble.textContent = text;
      bubble.classList.add("show");
    }
  }).catch(() => {
    if (!hovering || noticeActive) return;
    const text = WB_BUBBLE.ready;
    const small = (runtime?.settings.appearance.scale ?? 1) <= EXTERNAL_BUBBLE_MAX_SCALE;
    if (small) {
      bubble.classList.remove("show");
      void api.showExternalBubble(text);
    } else {
      void api.hideExternalBubble();
      bubble.textContent = text;
      bubble.classList.add("show");
    }
  });
}
function noticeText(n) {
  return n.title ? `${n.title}：${n.message}` : n.message;
}
function playNoticeAction(level) {
  if (!runtime || clickAnimating) return;
  const cls = level === "warning" ? "act-shake" : level === "success" ? "act-cheer" : "act-nod";
  const action = HOVER_ACTIONS.find((a) => a.cls === cls) ?? HOVER_ACTIONS[2];
  const src = runtime.imageUrls[action.state] ?? runtime.imageUrls.default;
  if (src && img.src !== src) img.src = src;
  clickAnimating = true;
  img.classList.remove(...HOVER_ACTIONS.map((a) => a.cls));
  void img.offsetWidth;
  img.classList.add(cls);
  window.setTimeout(() => {
    img.classList.remove(cls);
    clickAnimating = false;
    render();
  }, action.ms);
}
function showNotice(n) {
  noticeActive = true;
  const text = noticeText(n);
  const small = (runtime?.settings.appearance.scale ?? 1) <= EXTERNAL_BUBBLE_MAX_SCALE;
  if (small) {
    bubble.classList.remove("show");
    void api.showExternalBubble(text);
  } else {
    void api.hideExternalBubble();
    bubble.textContent = text;
    bubble.classList.add("show");
  }
  playNoticeAction(n.level ?? "info");
  if (noticeTimer !== null) window.clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => {
    noticeTimer = null;
    noticeActive = false;
    bubble.classList.remove("show");
    void api.hideExternalBubble();
    render();
    if (hovering) showHoverBubble();
    showNextNotice();
  }, n.ttlMs ?? 6e3);
}
function showNextNotice() {
  if (noticeActive) return;
  const next = noticeQueue.shift();
  if (next) showNotice(next);
}
function enqueueNotices(items) {
  if (!items.length) return;
  noticeQueue.push(...items.slice(0, 5));
  if (noticeQueue.length > 12) noticeQueue.splice(0, noticeQueue.length - 12);
  if (!noticeActive) showNextNotice();
}
function playHoverAction() {
  if (!runtime) return;
  showHoverBubble();
  if (clickAnimating) return;
  const action = HOVER_ACTIONS[Math.floor(Math.random() * HOVER_ACTIONS.length)];
  const urls = runtime.imageUrls;
  const src = urls[action.state] ?? urls.default;
  if (src && img.src !== src) img.src = src;
  clickAnimating = true;
  img.classList.remove(...HOVER_ACTIONS.map((a) => a.cls));
  void img.offsetWidth;
  img.classList.add(action.cls);
  window.setTimeout(() => {
    img.classList.remove(action.cls);
    clickAnimating = false;
    render();
  }, action.ms);
}
function bubbleText(s) {
  const map = {
    idle: "",
    preparing: "稍等~",
    thinking: "思考鸡...",
    tool: "忙活中",
    replying: "叮咚！",
    done: "搞定啦",
    error: "出了点岔子"
  };
  return map[s];
}
function applyRuntime(next) {
  runtime = next;
  currentState = "idle";
  img.alt = next.activePet?.name ?? "桌宠";
  render();
}
function baseName(filePath) {
  return filePath.split(/[\\/]/).pop() || filePath;
}
async function init() {
  applyRuntime(await api.getRuntime());
  api.onState((e) => {
    currentState = e.state;
    render();
  });
  api.onNotice(enqueueNotices);
  api.onRuntime(applyRuntime);
  window.addEventListener("pet:runtime", (e) => applyRuntime(e.detail));
  api.onImportFile((filePath) => {
    void api.readImageFile(filePath).then((url) => openImporter(url, baseName(filePath))).catch((err) => window.alert(`读取图片失败：${err instanceof Error ? err.message : String(err)}`));
  });
}
window.addEventListener("dragover", (e) => {
  e.preventDefault();
});
window.addEventListener("drop", (e) => {
  e.preventDefault();
  const file = e.dataTransfer?.files?.[0];
  if (!file) return;
  if (!file.type.startsWith("image/") && !/\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name)) {
    window.alert("请拖入 PNG / JPG / WebP / GIF / BMP 图片");
    return;
  }
  openImporterFromFile(file);
});
let dragging = false;
let moved = false;
let startX = 0;
let startY = 0;
let offsetX = 0;
let offsetY = 0;
img.addEventListener("mousedown", (e) => {
  if (e.button !== 0) return;
  dragging = true;
  moved = false;
  startX = e.screenX;
  startY = e.screenY;
  offsetX = e.offsetX;
  offsetY = e.offsetY;
  e.preventDefault();
});
window.addEventListener("mousemove", (e) => {
  if (!dragging) return;
  if (Math.abs(e.screenX - startX) > 4 || Math.abs(e.screenY - startY) > 4) moved = true;
  void api.dragMove(e.screenX - offsetX, e.screenY - offsetY);
});
window.addEventListener("mouseup", (e) => {
  if (!dragging) return;
  dragging = false;
  api.dragEnd(e.screenX - offsetX, e.screenY - offsetY);
});
img.addEventListener("mouseenter", () => {
  hovering = true;
  playHoverAction();
});
img.addEventListener("mouseleave", () => {
  hovering = false;
  if (!noticeActive) void api.hideExternalBubble();
  render();
});
img.addEventListener("dblclick", () => {
  if (moved) return;
  void api.openWorkBuddy().then((r) => {
    if (!r.ok) window.alert(`打开 WorkBuddy 失败：${r.error ?? "未知错误"}`);
  });
});
void init();
