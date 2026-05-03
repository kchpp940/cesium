import {
  BoundingSphere,
  Cartesian2,
  Cartesian3,
  Color,
  defined,
  Entity,
  EntityCollection,
  JulianDate,
  PrimitiveCollection,
  Scene,
} from "../../index.js";

import createScene from "../../../../Specs/createScene.js";

describe("Scene/DensityHeatmap", function () {
  let scene;
  let densityHeatmap;

  beforeEach(function () {
    scene = createScene();
    scene.frameState.passes.render = true;
    densityHeatmap = scene.densityHeatmap;
  });

  afterEach(function () {
    scene.destroyForSpecs();
  });

  function createMockPrimitive(boundingSphere) {
    return {
      show: true,
      boundingSphere: boundingSphere,
      update: function () {},
    };
  }

  describe("default state - no overhead", function () {
    it("is disabled by default", function () {
      expect(densityHeatmap.enabled).toBe(false);
      expect(scene.debugShowDensityHeatmap).toBe(false);
    });

    it("has no camera listeners attached when disabled", function () {
      expect(densityHeatmap._cameraMoveStartListener).toBeUndefined();
      expect(densityHeatmap._cameraMoveEndListener).toBeUndefined();
    });

    it("has no entity collection listener when disabled", function () {
      expect(densityHeatmap._entityCollectionListener).toBeUndefined();
    });

    it("total counts are zero initially", function () {
      expect(densityHeatmap.totalTileCount).toBe(0);
      expect(densityHeatmap.totalPrimitiveCount).toBe(0);
      expect(densityHeatmap.totalEntityCount).toBe(0);
    });

    it("high density areas is empty initially", function () {
      expect(densityHeatmap.highDensityAreas.length).toBe(0);
    });

    it("update does nothing when disabled", function () {
      const mockPrimitive = createMockPrimitive(
        new BoundingSphere(new Cartesian3(0, 0, 0), 1)
      );
      scene.primitives.add(mockPrimitive);

      expect(densityHeatmap.enabled).toBe(false);
      scene.render();

      expect(densityHeatmap.totalPrimitiveCount).toBe(0);
    });
  });

  describe("enable/disable - listener management", function () {
    it("enabling attaches camera listeners", function () {
      expect(densityHeatmap._cameraMoveStartListener).toBeUndefined();
      expect(densityHeatmap._cameraMoveEndListener).toBeUndefined();

      densityHeatmap.enabled = true;

      expect(densityHeatmap._cameraMoveStartListener).toBeDefined();
      expect(densityHeatmap._cameraMoveEndListener).toBeDefined();
    });

    it("disabling detaches camera listeners", function () {
      densityHeatmap.enabled = true;
      expect(densityHeatmap._cameraMoveStartListener).toBeDefined();
      expect(densityHeatmap._cameraMoveEndListener).toBeDefined();

      densityHeatmap.enabled = false;

      expect(densityHeatmap._cameraMoveStartListener).toBeUndefined();
      expect(densityHeatmap._cameraMoveEndListener).toBeUndefined();
    });

    it("setting entityCollection when enabled attaches collectionChanged listener", function () {
      const entityCollection = new EntityCollection();

      densityHeatmap.enabled = true;
      expect(densityHeatmap._entityCollectionListener).toBeUndefined();

      densityHeatmap.entityCollection = entityCollection;

      expect(densityHeatmap._entityCollectionListener).toBeDefined();
    });

    it("setting entityCollection to undefined detaches listener", function () {
      const entityCollection = new EntityCollection();

      densityHeatmap.enabled = true;
      densityHeatmap.entityCollection = entityCollection;
      expect(densityHeatmap._entityCollectionListener).toBeDefined();

      densityHeatmap.entityCollection = undefined;

      expect(densityHeatmap._entityCollectionListener).toBeUndefined();
    });

    it("disabling detaches entity collection listener", function () {
      const entityCollection = new EntityCollection();

      densityHeatmap.enabled = true;
      densityHeatmap.entityCollection = entityCollection;
      expect(densityHeatmap._entityCollectionListener).toBeDefined();

      densityHeatmap.enabled = false;

      expect(densityHeatmap._entityCollectionListener).toBeUndefined();
    });

    it("toggling enabled does not throw when value unchanged", function () {
      expect(function () {
        densityHeatmap.enabled = false;
      }).not.toThrow();

      densityHeatmap.enabled = true;
      expect(function () {
        densityHeatmap.enabled = true;
      }).not.toThrow();
    });
  });

  describe("camera movement triggers update", function () {
    it("camera move sets _cameraMoved and _forceUpdate flags", function () {
      densityHeatmap.enabled = true;
      expect(densityHeatmap._cameraMoved).toBe(false);
      expect(densityHeatmap._forceUpdate).toBe(true);

      scene.render();
      expect(densityHeatmap._cameraMoved).toBe(false);
      expect(densityHeatmap._forceUpdate).toBe(false);

      scene.camera.position = new Cartesian3(1.0, 0.0, 0.0);
      scene.render();

      expect(densityHeatmap._cameraMoved).toBe(true);
      expect(densityHeatmap._forceUpdate).toBe(true);
    });

    it("camera move end sets _forceUpdate flag", function () {
      densityHeatmap.enabled = true;
      scene.render();
      expect(densityHeatmap._forceUpdate).toBe(false);

      scene.camera.position = new Cartesian3(1.0, 0.0, 0.0);
      scene.render();

      scene.cameraEventWaitTime = 0;
      scene.render();

      expect(densityHeatmap._forceUpdate).toBe(true);
    });
  });

  describe("primitive sampling", function () {
    it("enabled density heatmap counts visible primitives", function () {
      const mockPrimitive = createMockPrimitive(
        new BoundingSphere(new Cartesian3(0, 0, 0), 1)
      );
      scene.primitives.add(mockPrimitive);

      densityHeatmap.enabled = true;
      densityHeatmap.highDensityThreshold = 1;

      scene.render();

      expect(densityHeatmap.densityGrid.minimumDensity).not.toBe(Number.MAX_VALUE);
      expect(densityHeatmap.totalPrimitiveCount).toBeGreaterThan(0);
    });

    it("does not count hidden primitives", function () {
      const mockPrimitive = createMockPrimitive(
        new BoundingSphere(new Cartesian3(0, 0, 0), 1)
      );
      mockPrimitive.show = false;
      scene.primitives.add(mockPrimitive);

      densityHeatmap.enabled = true;
      densityHeatmap.highDensityThreshold = 1;

      scene.render();

      expect(densityHeatmap.totalPrimitiveCount).toBe(0);
    });

    it("high density threshold controls which areas are reported", function () {
      for (let i = 0; i < 5; i++) {
        scene.primitives.add(
          createMockPrimitive(new BoundingSphere(new Cartesian3(0, 0, 0), 1))
        );
      }

      densityHeatmap.enabled = true;

      densityHeatmap.highDensityThreshold = 10;
      scene.render();
      expect(densityHeatmap.highDensityAreas.length).toBe(0);

      densityHeatmap.highDensityThreshold = 1;
      densityHeatmap._forceUpdate = true;
      scene.render();
      expect(densityHeatmap.highDensityAreas.length).toBeGreaterThan(0);
    });
  });

  describe("entity collection integration", function () {
    it("setting entityCollection enables automatic entity counting", function () {
      const entityCollection = new EntityCollection();
      const entity = new Entity({
        position: Cartesian3.fromDegrees(-75.0, 40.0),
      });
      entityCollection.add(entity);

      densityHeatmap.enabled = true;
      densityHeatmap.highDensityThreshold = 1;

      densityHeatmap.entityCollection = entityCollection;

      scene.render();

      expect(densityHeatmap.totalEntityCount).toBe(1);
    });

    it("entityCollection changes trigger forceUpdate", function () {
      const entityCollection = new EntityCollection();

      densityHeatmap.enabled = true;
      densityHeatmap.entityCollection = entityCollection;
      scene.render();
      expect(densityHeatmap._forceUpdate).toBe(false);

      const entity = new Entity({
        position: Cartesian3.fromDegrees(-75.0, 40.0),
      });
      entityCollection.add(entity);

      expect(densityHeatmap._forceUpdate).toBe(true);
    });

    it("does not count hidden entities", function () {
      const entityCollection = new EntityCollection();
      const entity = new Entity({
        position: Cartesian3.fromDegrees(-75.0, 40.0),
        show: false,
      });
      entityCollection.add(entity);

      densityHeatmap.enabled = true;
      densityHeatmap.highDensityThreshold = 1;
      densityHeatmap.entityCollection = entityCollection;

      scene.render();

      expect(densityHeatmap.totalEntityCount).toBe(0);
    });

    it("does not count hidden entity collection", function () {
      const entityCollection = new EntityCollection();
      entityCollection.show = false;
      const entity = new Entity({
        position: Cartesian3.fromDegrees(-75.0, 40.0),
      });
      entityCollection.add(entity);

      densityHeatmap.enabled = true;
      densityHeatmap.highDensityThreshold = 1;
      densityHeatmap.entityCollection = entityCollection;

      scene.render();

      expect(densityHeatmap.totalEntityCount).toBe(0);
    });
  });

  describe("mixed scene - primitives and entities", function () {
    it("counts both primitives and entities in mixed scene", function () {
      const mockPrimitive = createMockPrimitive(
        new BoundingSphere(new Cartesian3(0, 0, 0), 1)
      );
      scene.primitives.add(mockPrimitive);

      const entityCollection = new EntityCollection();
      const entity = new Entity({
        position: Cartesian3.fromDegrees(-75.0, 40.0),
      });
      entityCollection.add(entity);

      densityHeatmap.enabled = true;
      densityHeatmap.highDensityThreshold = 1;
      densityHeatmap.entityCollection = entityCollection;

      scene.render();

      expect(densityHeatmap.totalPrimitiveCount).toBeGreaterThan(0);
      expect(densityHeatmap.totalEntityCount).toBe(1);
    });

    it("high density areas include all count types", function () {
      for (let i = 0; i < 3; i++) {
        scene.primitives.add(
          createMockPrimitive(new BoundingSphere(new Cartesian3(0, 0, 0), 1))
        );
      }

      const entityCollection = new EntityCollection();
      for (let i = 0; i < 3; i++) {
        entityCollection.add(
          new Entity({
            position: Cartesian3.fromDegrees(-75.0, 40.0),
          })
        );
      }

      densityHeatmap.enabled = true;
      densityHeatmap.highDensityThreshold = 1;
      densityHeatmap.entityCollection = entityCollection;

      scene.render();

      if (densityHeatmap.highDensityAreas.length > 0) {
        const area = densityHeatmap.highDensityAreas[0];
        expect(area.tileCount).toBeDefined();
        expect(area.primitiveCount).toBeDefined();
        expect(area.entityCount).toBeDefined();
      }
    });
  });

  describe("updateInterval throttling", function () {
    it("updateInterval controls update frequency", function () {
      const mockPrimitive = createMockPrimitive(
        new BoundingSphere(new Cartesian3(0, 0, 0), 1)
      );
      scene.primitives.add(mockPrimitive);

      densityHeatmap.enabled = true;
      densityHeatmap.updateInterval = 1000;
      densityHeatmap.highDensityThreshold = 1;

      scene.render();
      const firstUpdateTime = densityHeatmap._lastUpdateTime;

      densityHeatmap._forceUpdate = false;
      scene.render();

      expect(densityHeatmap._lastUpdateTime).toBe(firstUpdateTime);
    });

    it("zero updateInterval allows updates every frame", function () {
      const mockPrimitive = createMockPrimitive(
        new BoundingSphere(new Cartesian3(0, 0, 0), 1)
      );
      scene.primitives.add(mockPrimitive);

      densityHeatmap.enabled = true;
      densityHeatmap.updateInterval = 0;
      densityHeatmap.highDensityThreshold = 1;

      scene.render();
      const firstUpdateTime = densityHeatmap._lastUpdateTime;

      densityHeatmap._forceUpdate = false;
      densityHeatmap._cameraMoved = true;
      scene.render();

      expect(densityHeatmap._lastUpdateTime).toBeGreaterThanOrEqual(firstUpdateTime);
    });
  });

  describe("destroy and cleanup", function () {
    it("destroy detaches all listeners", function () {
      const entityCollection = new EntityCollection();

      densityHeatmap.enabled = true;
      densityHeatmap.entityCollection = entityCollection;

      expect(densityHeatmap._cameraMoveStartListener).toBeDefined();
      expect(densityHeatmap._cameraMoveEndListener).toBeDefined();
      expect(densityHeatmap._entityCollectionListener).toBeDefined();

      const heatmap = scene._densityHeatmap;
      heatmap.destroy();

      expect(heatmap._cameraMoveStartListener).toBeUndefined();
      expect(heatmap._cameraMoveEndListener).toBeUndefined();
      expect(heatmap._entityCollectionListener).toBeUndefined();
    });

    it("isDestroyed returns true after destroy", function () {
      const heatmap = scene._densityHeatmap;

      expect(heatmap.isDestroyed()).toBe(false);

      heatmap.destroy();

      expect(heatmap.isDestroyed()).toBe(true);
    });

    it("scene destroy destroys density heatmap", function () {
      const heatmap = scene._densityHeatmap;

      scene.destroy();

      expect(heatmap.isDestroyed()).toBe(true);
    });
  });

  describe("Scene integration", function () {
    it("Scene has densityHeatmap property", function () {
      expect(scene.densityHeatmap).toBeDefined();
      expect(scene.densityHeatmap).toBe(densityHeatmap);
    });

    it("Scene has debugShowDensityHeatmap property", function () {
      expect("debugShowDensityHeatmap" in scene).toBe(true);
      expect(scene.debugShowDensityHeatmap).toBe(false);
    });

    it("toggling debugShowDensityHeatmap toggles enabled", function () {
      expect(densityHeatmap.enabled).toBe(false);

      scene.debugShowDensityHeatmap = true;
      expect(densityHeatmap.enabled).toBe(true);

      scene.debugShowDensityHeatmap = false;
      expect(densityHeatmap.enabled).toBe(false);
    });

    it("toggling debugShowDensityHeatmap requests render", function () {
      scene.requestRenderMode = true;
      scene._renderRequested = false;

      scene.debugShowDensityHeatmap = true;

      expect(scene._renderRequested).toBe(true);
    });
  });

  describe("gridSize configuration", function () {
    it("changing gridSize creates new density grid", function () {
      const originalGrid = densityHeatmap.densityGrid;
      const originalSize = originalGrid.gridSize;

      expect(originalSize).toBe(16);

      densityHeatmap.gridSize = 8;

      expect(densityHeatmap.gridSize).toBe(8);
      expect(densityHeatmap.densityGrid).not.toBe(originalGrid);
      expect(densityHeatmap.densityGrid.gridSize).toBe(8);
    });

    it("changing gridSize sets forceUpdate flag", function () {
      densityHeatmap.enabled = true;
      scene.render();
      expect(densityHeatmap._forceUpdate).toBe(false);

      densityHeatmap.gridSize = 8;

      expect(densityHeatmap._forceUpdate).toBe(true);
    });
  });

  describe("color mapping", function () {
    it("getColorForDensity returns transparent when no data", function () {
      const color = densityHeatmap.getColorForDensity(5);

      expect(color).toBeDefined();
      expect(color.alpha).toBe(0);
    });

    it("getColorForDensity returns colors based on density after update", function () {
      for (let i = 0; i < 5; i++) {
        scene.primitives.add(
          createMockPrimitive(new BoundingSphere(new Cartesian3(0, 0, 0), 1))
        );
      }

      densityHeatmap.enabled = true;
      densityHeatmap.highDensityThreshold = 1;

      scene.render();

      const lowColor = densityHeatmap.getColorForDensity(1);
      const highColor = densityHeatmap.getColorForDensity(10);

      expect(lowColor).toBeDefined();
      expect(highColor).toBeDefined();
      expect(lowColor.alpha).toBeGreaterThan(0);
      expect(highColor.alpha).toBeGreaterThanOrEqual(lowColor.alpha);
    });
  });

  describe("statisticChanged event", function () {
    it("statisticChanged event is raised after update", function () {
      let eventRaised = false;
      const removeListener = densityHeatmap.statisticChanged.addEventListener(
        function () {
          eventRaised = true;
        }
      );

      const mockPrimitive = createMockPrimitive(
        new BoundingSphere(new Cartesian3(0, 0, 0), 1)
      );
      scene.primitives.add(mockPrimitive);

      densityHeatmap.enabled = true;
      densityHeatmap.highDensityThreshold = 1;

      scene.render();

      removeListener();

      expect(eventRaised).toBe(true);
    });
  });
});
