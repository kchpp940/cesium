import {
  BoundingSphere,
  Cartesian2,
  Cartesian3,
  Color,
  CustomDataSource,
  DataSourceCollection,
  DataSourceDisplay,
  defined,
  Entity,
  GeometryInstance,
  JulianDate,
  Pass,
  Primitive,
  Rectangle,
  RectangleGeometry,
  EllipsoidSurfaceAppearance,
} from "../../index.js";

import createScene from "../../../../Specs/createScene.js";

describe(
  "Scene/RenderingContracts",
  function () {
    let scene;
    let frameState;

    const largeRectangle = Rectangle.fromDegrees(-1.0, -1.0, 1.0, 1.0);
    const smallRectangle = Rectangle.fromDegrees(
      -0.0001,
      -0.0001,
      0.0001,
      0.0001,
    );

    beforeAll(function () {
      scene = createScene();
      frameState = scene.frameState;
    });

    afterAll(function () {
      scene.destroyForSpecs();
    });

    afterEach(function () {
      scene.primitives.removeAll();
    });

    function createVisibleBoundingVolume() {
      const camera = scene.camera;
      camera.setView({
        destination: Cartesian3.fromDegrees(-75.59777, 40.03883, 1000.0),
      });
      return new BoundingSphere(Cartesian3.fromDegrees(-75.59777, 40.03883), 100.0);
    }

    function createMockCommand(options) {
      options = options ?? {};
      return {
        pass: options.pass ?? Pass.OPAQUE,
        boundingVolume: options.boundingVolume,
        owner: options.owner,
        execute: function () {},
        derivedCommands: {},
      };
    }

    describe("View.createPotentiallyVisibleSet command classification", function () {
      it("COMPUTE commands are classified into _computeCommandList, not frustum commands", function () {
        const bv = createVisibleBoundingVolume();
        const computeCommand = createMockCommand({
          pass: Pass.COMPUTE,
          boundingVolume: bv,
        });
        const regularCommand = createMockCommand({
          pass: Pass.OPAQUE,
          boundingVolume: bv,
        });

        frameState.commandList = [computeCommand, regularCommand];
        scene.renderForSpecs();

        const computeList = scene._computeCommandList;
        expect(computeList.length).toBeGreaterThanOrEqual(1);
        expect(computeList.indexOf(computeCommand)).not.toBe(-1);

        const frustumCommandsList = scene.view.frustumCommandsList;
        let foundInFrustum = false;
        for (let i = 0; i < frustumCommandsList.length; i++) {
          const frustumCommands = frustumCommandsList[i];
          for (let p = 0; p < Pass.NUMBER_OF_PASSES; p++) {
            const commands = frustumCommands.commands[p];
            if (commands.indexOf(computeCommand) !== -1) {
              foundInFrustum = true;
              break;
            }
          }
        }
        expect(foundInFrustum).toBe(false);
      });

      it("OVERLAY commands are classified into _overlayCommandList, not frustum commands", function () {
        const bv = createVisibleBoundingVolume();
        const overlayCommand = createMockCommand({
          pass: Pass.OVERLAY,
          boundingVolume: bv,
        });
        const regularCommand = createMockCommand({
          pass: Pass.OPAQUE,
          boundingVolume: bv,
        });

        frameState.commandList = [overlayCommand, regularCommand];
        scene.renderForSpecs();

        const overlayList = scene._overlayCommandList;
        expect(overlayList.length).toBeGreaterThanOrEqual(1);
        expect(overlayList.indexOf(overlayCommand)).not.toBe(-1);

        const frustumCommandsList = scene.view.frustumCommandsList;
        let foundInFrustum = false;
        for (let i = 0; i < frustumCommandsList.length; i++) {
          const frustumCommands = frustumCommandsList[i];
          for (let p = 0; p < Pass.NUMBER_OF_PASSES; p++) {
            const commands = frustumCommands.commands[p];
            if (commands.indexOf(overlayCommand) !== -1) {
              foundInFrustum = true;
              break;
            }
          }
        }
        expect(foundInFrustum).toBe(false);
      });

      it("Regular commands (non-COMPUTE, non-OVERLAY) are classified into frustum commands", function () {
        const bv = createVisibleBoundingVolume();
        const opaqueCommand = createMockCommand({
          pass: Pass.OPAQUE,
          boundingVolume: bv,
        });
        const translucentCommand = createMockCommand({
          pass: Pass.TRANSLUCENT,
          boundingVolume: bv,
        });

        frameState.commandList = [opaqueCommand, translucentCommand];
        scene.renderForSpecs();

        const computeList = scene._computeCommandList;
        expect(computeList.indexOf(opaqueCommand)).toBe(-1);
        expect(computeList.indexOf(translucentCommand)).toBe(-1);

        const overlayList = scene._overlayCommandList;
        expect(overlayList.indexOf(opaqueCommand)).toBe(-1);
        expect(overlayList.indexOf(translucentCommand)).toBe(-1);

        const frustumCommandsList = scene.view.frustumCommandsList;
        let foundOpaque = false;
        let foundTranslucent = false;
        for (let i = 0; i < frustumCommandsList.length; i++) {
          const frustumCommands = frustumCommandsList[i];
          const opaqueCommands = frustumCommands.commands[Pass.OPAQUE];
          const translucentCommands = frustumCommands.commands[Pass.TRANSLUCENT];
          if (opaqueCommands.indexOf(opaqueCommand) !== -1) {
            foundOpaque = true;
          }
          if (translucentCommands.indexOf(translucentCommand) !== -1) {
            foundTranslucent = true;
          }
        }
        expect(foundOpaque).toBe(true);
        expect(foundTranslucent).toBe(true);
      });

      it("_computeCommandList and _overlayCommandList are cleared before each frame", function () {
        const bv = createVisibleBoundingVolume();
        const computeCommand = createMockCommand({
          pass: Pass.COMPUTE,
          boundingVolume: bv,
        });
        const overlayCommand = createMockCommand({
          pass: Pass.OVERLAY,
          boundingVolume: bv,
        });

        frameState.commandList = [computeCommand, overlayCommand];
        scene.renderForSpecs();

        expect(scene._computeCommandList.length).toBeGreaterThan(0);
        expect(scene._overlayCommandList.length).toBeGreaterThan(0);

        frameState.commandList = [];
        scene.renderForSpecs();

        expect(scene._computeCommandList.length).toBe(0);
        expect(scene._overlayCommandList.length).toBe(0);
      });
    });

    describe("debugShowCommands/debugShowFrustums should not affect picking/depth behavior", function () {
      it("debugShowCommands property exists and is initially false", function () {
        expect(scene.debugShowCommands).toBeDefined();
        expect(scene.debugShowCommands).toBe(false);
      });

      it("debugShowFrustums property exists and is initially false", function () {
        expect(scene.debugShowFrustums).toBeDefined();
        expect(scene.debugShowFrustums).toBe(false);
      });

      it("picking still works correctly when debugShowCommands is enabled", function () {
        const originalDebugShowCommands = scene.debugShowCommands;

        try {
          scene.debugShowCommands = true;

          const primitive = new Primitive({
            geometryInstances: new GeometryInstance({
              geometry: new RectangleGeometry({
                rectangle: smallRectangle,
                vertexFormat: EllipsoidSurfaceAppearance.VERTEX_FORMAT,
              }),
            }),
            appearance: new EllipsoidSurfaceAppearance({
              aboveGround: false,
            }),
            asynchronous: false,
          });
          scene.primitives.add(primitive);

          scene.camera.setView({
            destination: largeRectangle,
          });

          scene.renderForSpecs();

          const center = new Cartesian2(
            scene.canvas.width / 2,
            scene.canvas.height / 2,
          );
          const pickedObjects = scene.drillPick(center);

          let foundPrimitive = false;
          for (let i = 0; i < pickedObjects.length; i++) {
            if (pickedObjects[i].primitive === primitive) {
              foundPrimitive = true;
              break;
            }
          }
          expect(foundPrimitive).toBe(true);
        } finally {
          scene.debugShowCommands = originalDebugShowCommands;
        }
      });

      it("picking still works correctly when debugShowFrustums is enabled", function () {
        const originalDebugShowFrustums = scene.debugShowFrustums;

        try {
          scene.debugShowFrustums = true;

          const primitive = new Primitive({
            geometryInstances: new GeometryInstance({
              geometry: new RectangleGeometry({
                rectangle: smallRectangle,
                vertexFormat: EllipsoidSurfaceAppearance.VERTEX_FORMAT,
              }),
            }),
            appearance: new EllipsoidSurfaceAppearance({
              aboveGround: false,
            }),
            asynchronous: false,
          });
          scene.primitives.add(primitive);

          scene.camera.setView({
            destination: largeRectangle,
          });

          scene.renderForSpecs();

          const center = new Cartesian2(
            scene.canvas.width / 2,
            scene.canvas.height / 2,
          );
          const pickedObjects = scene.drillPick(center);

          let foundPrimitive = false;
          for (let i = 0; i < pickedObjects.length; i++) {
            if (pickedObjects[i].primitive === primitive) {
              foundPrimitive = true;
              break;
            }
          }
          expect(foundPrimitive).toBe(true);
        } finally {
          scene.debugShowFrustums = originalDebugShowFrustums;
        }
      });

      it("pickPosition (depth pass) still works when debugShowCommands is enabled", function () {
        if (!scene.context.depthTexture) {
          pending("Depth texture not supported");
          return;
        }

        const originalDebugShowCommands = scene.debugShowCommands;

        try {
          scene.debugShowCommands = true;

          const primitive = new Primitive({
            geometryInstances: new GeometryInstance({
              geometry: new RectangleGeometry({
                rectangle: smallRectangle,
                vertexFormat: EllipsoidSurfaceAppearance.VERTEX_FORMAT,
              }),
            }),
            appearance: new EllipsoidSurfaceAppearance({
              aboveGround: false,
            }),
            asynchronous: false,
          });
          scene.primitives.add(primitive);

          scene.camera.setView({
            destination: largeRectangle,
          });

          scene.renderForSpecs();

          const center = new Cartesian2(
            scene.canvas.width / 2,
            scene.canvas.height / 2,
          );
          const position = scene.pickPositionWorldCoordinates(center);

          expect(position).toBeDefined();
          expect(position).not.toBeInstanceOf(Error);
        } finally {
          scene.debugShowCommands = originalDebugShowCommands;
        }
      });

      it("pickPosition (depth pass) still works when debugShowFrustums is enabled", function () {
        if (!scene.context.depthTexture) {
          pending("Depth texture not supported");
          return;
        }

        const originalDebugShowFrustums = scene.debugShowFrustums;

        try {
          scene.debugShowFrustums = true;

          const primitive = new Primitive({
            geometryInstances: new GeometryInstance({
              geometry: new RectangleGeometry({
                rectangle: smallRectangle,
                vertexFormat: EllipsoidSurfaceAppearance.VERTEX_FORMAT,
              }),
            }),
            appearance: new EllipsoidSurfaceAppearance({
              aboveGround: false,
            }),
            asynchronous: false,
          });
          scene.primitives.add(primitive);

          scene.camera.setView({
            destination: largeRectangle,
          });

          scene.renderForSpecs();

          const center = new Cartesian2(
            scene.canvas.width / 2,
            scene.canvas.height / 2,
          );
          const position = scene.pickPositionWorldCoordinates(center);

          expect(position).toBeDefined();
          expect(position).not.toBeInstanceOf(Error);
        } finally {
          scene.debugShowFrustums = originalDebugShowFrustums;
        }
      });
    });

    describe("DataSourceDisplay/Visualizer Entity primitives follow standard render path", function () {
      let dataSourceDisplay;
      let dataSourceCollection;

      beforeEach(function () {
        dataSourceCollection = new DataSourceCollection();
        dataSourceDisplay = new DataSourceDisplay({
          scene: scene,
          dataSourceCollection: dataSourceCollection,
        });
      });

      afterEach(function () {
        dataSourceDisplay =
          dataSourceDisplay && !dataSourceDisplay.isDestroyed()
            ? dataSourceDisplay.destroy()
            : undefined;
        dataSourceCollection =
          dataSourceCollection && !dataSourceCollection.isDestroyed()
            ? dataSourceCollection.destroy()
            : undefined;
      });

      it("DataSourceDisplay adds Entity primitives to scene.primitives", function () {
        const dataSource = new CustomDataSource("test");
        dataSourceCollection.add(dataSource);

        const entity = new Entity({
          position: Cartesian3.fromDegrees(-75.59777, 40.03883, 100),
          point: {
            color: Color.RED,
            pixelSize: 10,
          },
        });
        dataSource.entities.add(entity);

        const time = JulianDate.now();
        dataSourceDisplay.update(time);
        scene.renderForSpecs();

        let foundPrimitive = false;
        function checkPrimitives(collection) {
          for (let i = 0; i < collection.length; i++) {
            const primitive = collection.get(i);
            if (primitive.isDestroyed && primitive.isDestroyed()) {
              continue;
            }
            if (
              defined(primitive._billboardCollection) ||
              defined(primitive._labelCollection) ||
              defined(primitive._pointPrimitiveCollection)
            ) {
              foundPrimitive = true;
            }
            if (primitive instanceof Primitive) {
              foundPrimitive = true;
            }
            if (typeof primitive.get === "function") {
              checkPrimitives(primitive);
            }
          }
        }
        checkPrimitives(scene.primitives);
        expect(foundPrimitive).toBe(true);
      });

      it("Entity primitives generate actual DrawCommand objects in frameState.commandList", function () {
        const dataSource = new CustomDataSource("test");
        dataSourceCollection.add(dataSource);

        const entity = new Entity({
          position: Cartesian3.fromDegrees(-75.59777, 40.03883, 100),
          point: {
            color: Color.RED,
            pixelSize: 10,
          },
        });
        dataSource.entities.add(entity);

        scene.camera.setView({
          destination: Cartesian3.fromDegrees(-75.59777, 40.03883, 200.0),
        });

        const time = JulianDate.now();
        dataSourceDisplay.update(time);

        scene.initializeFrame();
        scene.updateFrameState();
        scene._primitives.update(frameState);

        expect(frameState.commandList.length).toBeGreaterThan(0);

        let foundDrawCommand = false;
        for (let i = 0; i < frameState.commandList.length; i++) {
          const cmd = frameState.commandList[i];
          if (
            defined(cmd.pass) &&
            defined(cmd.execute) &&
            typeof cmd.execute === "function"
          ) {
            foundDrawCommand = true;
            break;
          }
        }
        expect(foundDrawCommand).toBe(true);
      });

      it("Entity commands are classified into standard frustum commands, NOT in _computeCommandList", function () {
        const dataSource = new CustomDataSource("test");
        dataSourceCollection.add(dataSource);

        const entity = new Entity({
          position: Cartesian3.fromDegrees(-75.59777, 40.03883, 100),
          point: {
            color: Color.RED,
            pixelSize: 10,
          },
        });
        dataSource.entities.add(entity);

        scene.camera.setView({
          destination: Cartesian3.fromDegrees(-75.59777, 40.03883, 200.0),
        });

        const time = JulianDate.now();
        dataSourceDisplay.update(time);
        scene.renderForSpecs();

        const frustumCommandsList = scene.view.frustumCommandsList;
        let hasCommandsInFrustum = false;
        for (let i = 0; i < frustumCommandsList.length; i++) {
          const frustumCommands = frustumCommandsList[i];
          for (let p = 0; p < Pass.NUMBER_OF_PASSES; p++) {
            if (frustumCommands.indices[p] > 0) {
              hasCommandsInFrustum = true;
              break;
            }
          }
        }
        expect(hasCommandsInFrustum).toBe(true);

        expect(scene._computeCommandList.length).toBe(0);
      });

      it("Entity commands are NOT classified into _overlayCommandList", function () {
        const dataSource = new CustomDataSource("test");
        dataSourceCollection.add(dataSource);

        const entity = new Entity({
          position: Cartesian3.fromDegrees(-75.59777, 40.03883, 100),
          point: {
            color: Color.RED,
            pixelSize: 10,
          },
        });
        dataSource.entities.add(entity);

        scene.camera.setView({
          destination: Cartesian3.fromDegrees(-75.59777, 40.03883, 200.0),
        });

        const time = JulianDate.now();
        dataSourceDisplay.update(time);
        scene.renderForSpecs();

        expect(scene._overlayCommandList.length).toBe(0);
      });

      it("Entity with billboard follows standard render path and is pickable", function () {
        const dataSource = new CustomDataSource("test");
        dataSourceCollection.add(dataSource);

        const entity = new Entity({
          position: Cartesian3.fromDegrees(-75.59777, 40.03883, 100),
          billboard: {
            image: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==",
          },
        });
        dataSource.entities.add(entity);

        scene.camera.setView({
          destination: Cartesian3.fromDegrees(-75.59777, 40.03883, 200.0),
        });

        const time = JulianDate.now();
        dataSourceDisplay.update(time);
        scene.renderForSpecs();

        const center = new Cartesian2(
          scene.canvas.width / 2,
          scene.canvas.height / 2,
        );
        const pickedObjects = scene.drillPick(center);

        let foundEntity = false;
        for (let i = 0; i < pickedObjects.length; i++) {
          if (pickedObjects[i].id === entity) {
            foundEntity = true;
            break;
          }
        }
        expect(foundEntity).toBe(true);
      });
    });
  },
  "WebGL",
);
