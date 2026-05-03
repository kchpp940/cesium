import BoundingSphere from "../Core/BoundingSphere.js";
import Cartesian2 from "../Core/Cartesian2.js";
import Cartesian3 from "../Core/Cartesian3.js";
import Color from "../Core/Color.js";
import CullingVolume from "../Core/CullingVolume.js";
import defined from "../Core/defined.js";
import destroyObject from "../Core/destroyObject.js";
import Event from "../Core/Event.js";
import Intersect from "../Core/Intersect.js";
import CesiumMath from "../Core/Math.js";
import BoundingSphereState from "../DataSources/BoundingSphereState.js";
import EntityCollection from "../DataSources/EntityCollection.js";
import JulianDate from "../Core/JulianDate.js";
import Cesium3DTileset from "./Cesium3DTileset.js";
import PrimitiveCollection from "./PrimitiveCollection.js";
import SceneTransforms from "./SceneTransforms.js";

const DensityHeatmapType = {
  CESIUM_3D_TILE: 0,
  PRIMITIVE: 1,
  ENTITY: 2,
};
Object.freeze(DensityHeatmapType);

const scratchCartesian2 = new Cartesian2();
const scratchCartesian3 = new Cartesian3();
const scratchBoundingSphere = new BoundingSphere();

const heatmapColors = [
  new Color(0.0, 1.0, 0.0, 0.15),
  new Color(1.0, 1.0, 0.0, 0.25),
  new Color(1.0, 0.65, 0.0, 0.35),
  new Color(1.0, 0.0, 0.0, 0.5),
];

function DensityCell() {
  this.count = 0;
  this.tileCount = 0;
  this.primitiveCount = 0;
  this.entityCount = 0;
  this.density = 0.0;
}

function DensityGrid(options) {
  options = options ?? {};

  this._gridSize = options.gridSize ?? 16;
  this._cells = [];
  this._minimumDensity = Number.MAX_VALUE;
  this._maximumDensity = -Number.MAX_VALUE;
  this._highDensityThreshold = options.highDensityThreshold ?? 10;

  this._initializeCells();
}

Object.defineProperties(DensityGrid.prototype, {
  gridSize: {
    get: function () {
      return this._gridSize;
    },
  },
  minimumDensity: {
    get: function () {
      return this._minimumDensity;
    },
  },
  maximumDensity: {
    get: function () {
      return this._maximumDensity;
    },
  },
  highDensityThreshold: {
    get: function () {
      return this._highDensityThreshold;
    },
    set: function (value) {
      this._highDensityThreshold = value;
    },
  },
});

DensityGrid.prototype._initializeCells = function () {
  const cells = this._cells;
  const gridSize = this._gridSize;
  cells.length = 0;
  for (let i = 0; i < gridSize * gridSize; ++i) {
    cells.push(new DensityCell());
  }
};

DensityGrid.prototype.reset = function () {
  const cells = this._cells;
  const length = cells.length;
  for (let i = 0; i < length; ++i) {
    const cell = cells[i];
    cell.count = 0;
    cell.tileCount = 0;
    cell.primitiveCount = 0;
    cell.entityCount = 0;
    cell.density = 0.0;
  }
  this._minimumDensity = Number.MAX_VALUE;
  this._maximumDensity = -Number.MAX_VALUE;
};

DensityGrid.prototype.getCell = function (gridX, gridY) {
  const gridSize = this._gridSize;
  if (gridX < 0 || gridX >= gridSize || gridY < 0 || gridY >= gridSize) {
    return undefined;
  }
  return this._cells[gridY * gridSize + gridX];
};

DensityGrid.prototype._getGridCoordinates = function (
  screenPosition,
  viewportWidth,
  viewportHeight,
  result
) {
  const gridSize = this._gridSize;
  const x = Math.floor((screenPosition.x / viewportWidth) * gridSize);
  const y = Math.floor((screenPosition.y / viewportHeight) * gridSize);
  result.x = CesiumMath.clamp(x, 0, gridSize - 1);
  result.y = CesiumMath.clamp(y, 0, gridSize - 1);
  return result;
};

DensityGrid.prototype._computeDensity = function () {
  const cells = this._cells;
  const length = cells.length;
  let minDensity = Number.MAX_VALUE;
  let maxDensity = -Number.MAX_VALUE;

  for (let i = 0; i < length; ++i) {
    const cell = cells[i];
    cell.density = cell.count;
    minDensity = Math.min(minDensity, cell.density);
    maxDensity = Math.max(maxDensity, cell.density);
  }

  this._minimumDensity = minDensity;
  this._maximumDensity = maxDensity;
};

function DensityHeatmap(scene, options) {
  options = options ?? {};

  this._scene = scene;
  this._enabled = false;
  this._gridSize = options.gridSize ?? 16;
  this._highDensityThreshold = options.highDensityThreshold ?? 10;
  this._updateInterval = options.updateInterval ?? 200;
  this._lastUpdateTime = 0;
  this._cameraMoved = false;
  this._forceUpdate = false;

  this._densityGrid = new DensityGrid({
    gridSize: this._gridSize,
    highDensityThreshold: this._highDensityThreshold,
  });

  this._statisticChanged = new Event();
  this._highDensityAreas = [];

  this._cameraMoveStartListener = undefined;
  this._cameraMoveEndListener = undefined;

  this._totalTileCount = 0;
  this._totalPrimitiveCount = 0;
  this._totalEntityCount = 0;

  this._entityCollection = undefined;
  this._entityCollectionListener = undefined;
}

Object.defineProperties(DensityHeatmap.prototype, {
  enabled: {
    get: function () {
      return this._enabled;
    },
    set: function (value) {
      if (this._enabled !== value) {
        this._enabled = value;
        if (value) {
          this._attachListeners();
          this._forceUpdate = true;
        } else {
          this._detachListeners();
        }
      }
    },
  },
  gridSize: {
    get: function () {
      return this._gridSize;
    },
    set: function (value) {
      if (this._gridSize !== value) {
        this._gridSize = value;
        this._densityGrid = new DensityGrid({
          gridSize: value,
          highDensityThreshold: this._highDensityThreshold,
        });
        this._forceUpdate = true;
      }
    },
  },
  highDensityThreshold: {
    get: function () {
      return this._highDensityThreshold;
    },
    set: function (value) {
      this._highDensityThreshold = value;
      this._densityGrid.highDensityThreshold = value;
    },
  },
  updateInterval: {
    get: function () {
      return this._updateInterval;
    },
    set: function (value) {
      this._updateInterval = value;
    },
  },
  statisticChanged: {
    get: function () {
      return this._statisticChanged;
    },
  },
  highDensityAreas: {
    get: function () {
      return this._highDensityAreas;
    },
  },
  densityGrid: {
    get: function () {
      return this._densityGrid;
    },
  },
  totalTileCount: {
    get: function () {
      return this._totalTileCount;
    },
  },
  totalPrimitiveCount: {
    get: function () {
      return this._totalPrimitiveCount;
    },
  },
  totalEntityCount: {
    get: function () {
      return this._totalEntityCount;
    },
  },
  entityCollection: {
    get: function () {
      return this._entityCollection;
    },
    set: function (value) {
      if (this._entityCollection !== value) {
        if (defined(this._entityCollectionListener)) {
          this._entityCollection.collectionChanged.removeEventListener(
            this._entityCollectionListener
          );
          this._entityCollectionListener = undefined;
        }

        this._entityCollection = value;

        if (defined(value) && this._enabled) {
          const that = this;
          this._entityCollectionListener = function () {
            that._forceUpdate = true;
          };
          value.collectionChanged.addEventListener(this._entityCollectionListener);
          this._forceUpdate = true;
        }
      }
    },
  },
});

DensityHeatmap.prototype._attachListeners = function () {
  const scene = this._scene;
  const camera = scene.camera;

  this._cameraMoveStartListener = camera.moveStart.addEventListener(
    function () {
      this._cameraMoved = true;
      this._forceUpdate = true;
    },
    this
  );

  this._cameraMoveEndListener = camera.moveEnd.addEventListener(
    function () {
      this._cameraMoved = true;
      this._lastUpdateTime = 0;
      this._forceUpdate = true;
    },
    this
  );

  if (defined(this._entityCollection)) {
    const that = this;
    this._entityCollectionListener = function () {
      that._forceUpdate = true;
    };
    this._entityCollection.collectionChanged.addEventListener(
      this._entityCollectionListener
    );
  }
};

DensityHeatmap.prototype._detachListeners = function () {
  const camera = this._scene.camera;

  if (defined(this._cameraMoveStartListener)) {
    camera.moveStart.removeEventListener(this._cameraMoveStartListener);
    this._cameraMoveStartListener = undefined;
  }

  if (defined(this._cameraMoveEndListener)) {
    camera.moveEnd.removeEventListener(this._cameraMoveEndListener);
    this._cameraMoveEndListener = undefined;
  }

  if (defined(this._entityCollectionListener)) {
    if (defined(this._entityCollection)) {
      this._entityCollection.collectionChanged.removeEventListener(
        this._entityCollectionListener
      );
    }
    this._entityCollectionListener = undefined;
  }

  this._cameraMoved = false;
};

DensityHeatmap.prototype._shouldUpdate = function (currentTime) {
  if (!this._enabled) {
    return false;
  }

  if (this._forceUpdate) {
    return true;
  }

  if (this._cameraMoved) {
    const timeSinceLastUpdate = currentTime - this._lastUpdateTime;
    if (timeSinceLastUpdate >= this._updateInterval) {
      return true;
    }
  }

  return false;
};

DensityHeatmap.prototype._getObjectBoundingSphere = function (object) {
  if (object instanceof Cesium3DTileset) {
    return object.boundingSphere;
  }

  if (defined(object.boundingSphere)) {
    return object.boundingSphere;
  }

  if (defined(object._boundingSphereWC)) {
    return object._boundingSphereWC;
  }

  return undefined;
};

DensityHeatmap.prototype._isVisibleInFrustum = function (
  boundingSphere,
  cullingVolume
) {
  if (!defined(boundingSphere) || !defined(cullingVolume)) {
    return false;
  }

  const intersect = cullingVolume.computeVisibility(boundingSphere);
  return intersect !== Intersect.OUTSIDE;
};

DensityHeatmap.prototype._projectToScreen = function (
  position,
  frameState,
  result
) {
  return SceneTransforms.wgs84ToWindowCoordinates(
    frameState.context.scene,
    position,
    result
  );
};

DensityHeatmap.prototype._samplePosition = function (
  position,
  frameState,
  densityGrid,
  viewportWidth,
  viewportHeight,
  type
) {
  const screenPosition = this._projectToScreen(
    position,
    frameState,
    scratchCartesian2
  );
  if (!defined(screenPosition)) {
    return false;
  }

  if (
    screenPosition.x < 0 ||
    screenPosition.x > viewportWidth ||
    screenPosition.y < 0 ||
    screenPosition.y > viewportHeight
  ) {
    return false;
  }

  const gridCoords = densityGrid._getGridCoordinates(
    screenPosition,
    viewportWidth,
    viewportHeight,
    scratchCartesian2
  );

  const cell = densityGrid.getCell(gridCoords.x, gridCoords.y);
  if (defined(cell)) {
    cell.count++;
    if (type === DensityHeatmapType.CESIUM_3D_TILE) {
      cell.tileCount++;
    } else if (type === DensityHeatmapType.PRIMITIVE) {
      cell.primitiveCount++;
    } else if (type === DensityHeatmapType.ENTITY) {
      cell.entityCount++;
    }
    return true;
  }
  return false;
};

DensityHeatmap.prototype._sampleTileset = function (
  tileset,
  frameState,
  densityGrid,
  viewportWidth,
  viewportHeight
) {
  const selectedTiles = tileset._selectedTiles;
  const length = selectedTiles.length;

  for (let i = 0; i < length; ++i) {
    const tile = selectedTiles[i];
    this._sampleTile(tile, frameState, densityGrid, viewportWidth, viewportHeight);
    this._totalTileCount++;
  }
};

DensityHeatmap.prototype._sampleTile = function (
  tile,
  frameState,
  densityGrid,
  viewportWidth,
  viewportHeight
) {
  const boundingVolume = tile._boundingVolume;
  if (!defined(boundingVolume)) {
    return;
  }

  let center;
  if (defined(boundingVolume.boundingSphere)) {
    center = boundingVolume.boundingSphere.center;
  } else if (defined(boundingVolume.center)) {
    center = boundingVolume.center;
  } else {
    return;
  }

  this._samplePosition(
    center,
    frameState,
    densityGrid,
    viewportWidth,
    viewportHeight,
    DensityHeatmapType.CESIUM_3D_TILE
  );
};

DensityHeatmap.prototype._samplePrimitiveCollection = function (
  collection,
  frameState,
  densityGrid,
  viewportWidth,
  viewportHeight
) {
  const primitives = collection._primitives;
  const length = primitives.length;

  for (let i = 0; i < length; ++i) {
    const primitive = primitives[i];
    this._samplePrimitive(
      primitive,
      frameState,
      densityGrid,
      viewportWidth,
      viewportHeight
    );
  }
};

DensityHeatmap.prototype._samplePrimitive = function (
  primitive,
  frameState,
  densityGrid,
  viewportWidth,
  viewportHeight
) {
  if (!primitive.show) {
    return;
  }

  if (primitive instanceof PrimitiveCollection) {
    this._samplePrimitiveCollection(
      primitive,
      frameState,
      densityGrid,
      viewportWidth,
      viewportHeight
    );
    return;
  }

  if (primitive instanceof Cesium3DTileset) {
    this._sampleTileset(
      primitive,
      frameState,
      densityGrid,
      viewportWidth,
      viewportHeight
    );
    return;
  }

  const boundingSphere = this._getObjectBoundingSphere(primitive);
  if (!defined(boundingSphere)) {
    return;
  }

  const cullingVolume = frameState.cullingVolume;
  if (!this._isVisibleInFrustum(boundingSphere, cullingVolume)) {
    return;
  }

  if (
    this._samplePosition(
      boundingSphere.center,
      frameState,
      densityGrid,
      viewportWidth,
      viewportHeight,
      DensityHeatmapType.PRIMITIVE
    )
  ) {
    this._totalPrimitiveCount++;
  }
};

DensityHeatmap.prototype._sampleEntityCollection = function (
  entityCollection,
  frameState,
  time,
  densityGrid,
  viewportWidth,
  viewportHeight
) {
  if (!defined(entityCollection) || !entityCollection.show) {
    return;
  }

  const entities = entityCollection.values;
  const length = entities.length;

  for (let i = 0; i < length; ++i) {
    const entity = entities[i];
    this._sampleEntity(entity, frameState, time, densityGrid, viewportWidth, viewportHeight);
  }
};

DensityHeatmap.prototype._sampleEntity = function (
  entity,
  frameState,
  time,
  densityGrid,
  viewportWidth,
  viewportHeight
) {
  if (!entity.isShowing) {
    return;
  }

  if (defined(entity.position)) {
    const position = entity.position.getValue(time, scratchCartesian3);
    if (defined(position)) {
      if (
        this._samplePosition(
          position,
          frameState,
          densityGrid,
          viewportWidth,
          viewportHeight,
          DensityHeatmapType.ENTITY
        )
      ) {
        this._totalEntityCount++;
      }
      return;
    }
  }

  const scene = this._scene;
  if (defined(scene._dataSourceDisplay)) {
    const state = scene._dataSourceDisplay.getBoundingSphere(
      entity,
      true,
      scratchBoundingSphere
    );
    if (state === BoundingSphereState.DONE) {
      const cullingVolume = frameState.cullingVolume;
      if (this._isVisibleInFrustum(scratchBoundingSphere, cullingVolume)) {
        if (
          this._samplePosition(
            scratchBoundingSphere.center,
            frameState,
            densityGrid,
            viewportWidth,
            viewportHeight,
            DensityHeatmapType.ENTITY
          )
        ) {
          this._totalEntityCount++;
        }
      }
    }
  }
};

DensityHeatmap.prototype._updateStatistics = function (frameState) {
  const scene = this._scene;
  const densityGrid = this._densityGrid;
  const context = scene.context;
  const viewportWidth = context.drawingBufferWidth;
  const viewportHeight = context.drawingBufferHeight;

  if (viewportWidth === 0 || viewportHeight === 0) {
    return;
  }

  densityGrid.reset();
  this._totalTileCount = 0;
  this._totalPrimitiveCount = 0;
  this._totalEntityCount = 0;

  this._samplePrimitiveCollection(
    scene._primitives,
    frameState,
    densityGrid,
    viewportWidth,
    viewportHeight
  );
  this._samplePrimitiveCollection(
    scene._groundPrimitives,
    frameState,
    densityGrid,
    viewportWidth,
    viewportHeight
  );

  if (defined(this._entityCollection)) {
    const time = scene.frameState.time ?? JulianDate.now();
    this._sampleEntityCollection(
      this._entityCollection,
      frameState,
      time,
      densityGrid,
      viewportWidth,
      viewportHeight
    );
  }

  densityGrid._computeDensity();
  this._findHighDensityAreas();

  this._statisticChanged.raiseEvent(this);
};

DensityHeatmap.prototype._findHighDensityAreas = function () {
  const highDensityAreas = this._highDensityAreas;
  highDensityAreas.length = 0;

  const densityGrid = this._densityGrid;
  const gridSize = densityGrid.gridSize;
  const threshold = this._highDensityThreshold;

  for (let y = 0; y < gridSize; ++y) {
    for (let x = 0; x < gridSize; ++x) {
      const cell = densityGrid.getCell(x, y);
      if (defined(cell) && cell.density >= threshold) {
        highDensityAreas.push({
          gridX: x,
          gridY: y,
          density: cell.density,
          tileCount: cell.tileCount,
          primitiveCount: cell.primitiveCount,
          entityCount: cell.entityCount,
        });
      }
    }
  }
};

DensityHeatmap.prototype.update = function (frameState, currentTime) {
  if (!this._enabled) {
    return;
  }

  if (this._shouldUpdate(currentTime)) {
    this._updateStatistics(frameState);
    this._lastUpdateTime = currentTime;
    this._cameraMoved = false;
    this._forceUpdate = false;
  }
};

DensityHeatmap.prototype.getColorForDensity = function (density) {
  const densityGrid = this._densityGrid;
  const minDensity = densityGrid.minimumDensity;
  const maxDensity = densityGrid.maximumDensity;

  if (
    minDensity === Number.MAX_VALUE ||
    maxDensity === -Number.MAX_VALUE
  ) {
    return Color.clone(Color.TRANSPARENT);
  }

  const range = maxDensity - minDensity + CesiumMath.EPSILON7;
  const normalizedDensity = CesiumMath.clamp(
    (density - minDensity) / range,
    0.0,
    1.0
  );

  const lastIndex = heatmapColors.length - 1.0;
  const colorPosition = normalizedDensity * lastIndex;
  const colorPositionFloor = Math.floor(colorPosition);
  const colorPositionCeil = Math.ceil(colorPosition);
  const t = colorPosition - colorPositionFloor;

  const colorZero = heatmapColors[colorPositionFloor];
  const colorOne = heatmapColors[colorPositionCeil];

  const result = Color.clone(Color.TRANSPARENT);
  result.red = CesiumMath.lerp(colorZero.red, colorOne.red, t);
  result.green = CesiumMath.lerp(colorZero.green, colorOne.green, t);
  result.blue = CesiumMath.lerp(colorZero.blue, colorOne.blue, t);
  result.alpha = CesiumMath.lerp(colorZero.alpha, colorOne.alpha, t);

  return result;
};

DensityHeatmap.prototype.isDestroyed = function () {
  return false;
};

DensityHeatmap.prototype.destroy = function () {
  this._detachListeners();

  this._densityGrid = undefined;
  this._highDensityAreas.length = 0;
  this._statisticChanged = undefined;
  this._scene = undefined;
  this._entityCollection = undefined;

  return destroyObject(this);
};

DensityHeatmap.DensityHeatmapType = DensityHeatmapType;
export default DensityHeatmap;
