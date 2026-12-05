/**
 * 空间哈希网格（纯整数键，零字符串分配与 GC 卡顿）
 */
export class SpatialGrid {
  constructor(cellSize = 128) {
    this.cellSize = cellSize;
    this.cells = new Map();
    this._usedKeys = [];
  }

  clear() {
    for (let i = 0; i < this._usedKeys.length; i++) {
      const bucket = this.cells.get(this._usedKeys[i]);
      if (bucket) bucket.length = 0;
    }
    this._usedKeys.length = 0;
  }

  _key(cx, cy) {
    return (cx + 32768) * 65536 + (cy + 32768);
  }

  insert(entity) {
    const cx = Math.floor(entity.x / this.cellSize);
    const cy = Math.floor(entity.y / this.cellSize);
    const key = this._key(cx, cy);
    let bucket = this.cells.get(key);
    if (!bucket) {
      bucket = [];
      this.cells.set(key, bucket);
    }
    if (bucket.length === 0) {
      this._usedKeys.push(key);
    }
    bucket.push(entity);
  }

  queryRadius(x, y, radius, out = []) {
    out.length = 0;
    const minX = Math.floor((x - radius) / this.cellSize);
    const maxX = Math.floor((x + radius) / this.cellSize);
    const minY = Math.floor((y - radius) / this.cellSize);
    const maxY = Math.floor((y + radius) / this.cellSize);

    for (let cx = minX; cx <= maxX; cx++) {
      for (let cy = minY; cy <= maxY; cy++) {
        const bucket = this.cells.get(this._key(cx, cy));
        if (!bucket || bucket.length === 0) continue;
        for (let i = 0; i < bucket.length; i++) {
          out.push(bucket[i]);
        }
      }
    }
    return out;
  }
}
