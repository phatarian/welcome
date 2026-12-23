/* =========================================
   PHATARIAN — hero/hero.js
   Hero WebGPU: logo 3D, vệ tinh, HDRI, tương tác,
   vòng lặp render.

   Ánh sáng/bóng/color management nằm ở js/lighting/*.
   Hằng số cấu hình nằm ở ./config.js.
========================================= */

import * as THREE from "three/webgpu";

import { loadFirstAvailable } from "./load-first.js";

import {
  GLTFLoader
} from "three/addons/loaders/GLTFLoader.js";

import {
  DRACOLoader
} from "three/addons/loaders/DRACOLoader.js";

import {
  MeshoptDecoder
} from "three/addons/libs/meshopt_decoder.module.js";

import {
  RGBELoader
} from "three/addons/loaders/RGBELoader.js";

import {
  EXRLoader
} from "three/addons/loaders/EXRLoader.js";

import {
  ASSETS,
  HERO,
  FONT,
  PERF,
  SUBMODEL_MATERIAL,
  positive,
  nonNegative,
  LOOK,
  SHADOW,
  CAMERA,
  LOGO,
  ORBIT,
  BLOOM,
  INERTIA,
  MODES,
  TAU,
  random,
  clamp
} from "./config.js";

import {
  splitSubModels,
  fitModel,
  getLogoRadius,
  registerModelMeshes
} from "./model-utils.js";

import { EmissiveBloom } from "./bloom.js";

import { applyHeroTypography } from "./typography.js";

import {
  FpsMeter,
  formatFps,
  fpsLogEnabled
} from "./fps.js";

import {
  UniversalMaterial,
  isUniversal,
  usesAlpha
} from "./universal-material.js";

import {
  advanceInertia,
  isInertiaActive,
  smoothDragVelocity,
  releaseSpin
} from "./inertia.js";

import { ColorManagement } from "../lighting/ColorManagement.js";

import { ShadowManager } from "../lighting/ShadowManager.js";

import { LightingFallback } from "../lighting/LightingFallback.js";

import { LightingLoader } from "../lighting/LightingLoader.js";

import { loadHDRI } from "../lighting/HDRILoader.js";

import {
  LIGHTING_MODE,
  resolveLightingMode,
  buildLightingReport,
  printLightingReport
} from "../lighting/LightingMode.js";


/* =========================================
   08. WEBGPU RENDERER

   SRGB + SOFT SHADOW (tone mapping: ColorManagement.js)
========================================= */

/*
  Pixel ratio dùng để render: devicePixelRatio bị chặn trên
  bởi PERF (màn hình hẹp / cảm ứng dùng mức thấp hơn).
  Chi phí GPU của Hero tỉ lệ với số pixel nên đây là núm vặn
  hiệu quả nhất cho FPS ổn định.
*/

function renderPixelRatio() {

  const narrow = matchMedia(
    "(max-width: 650px), (pointer: coarse)"
  ).matches;

  const cap = positive(
    narrow
      ? PERF.mobileMaxPixelRatio
      : PERF.maxPixelRatio,
    1.5
  );

  return Math.min(window.devicePixelRatio || 1, cap);
}

function configureRenderer(renderer) {

  renderer.setClearColor(0x000000, 0);

  renderer.setPixelRatio(renderPixelRatio());

  /*
    Display output.
  */

  renderer.outputColorSpace =
    THREE.SRGBColorSpace;

  /*
    Tone mapping + exposure KHÔNG đặt ở đây:
    ColorManagement.js là nơi duy nhất ghi
    renderer.toneMapping / toneMappingExposure
    (tránh áp dụng Exposure hai lần).
  */

  /*
    Soft self-shadow.
  */

  renderer.shadowMap.enabled =
    SHADOW.enabled;

  renderer.shadowMap.type =
    THREE.PCFShadowMap;

  /*
    Logo chuyển động nên shadow map
    cần cập nhật cùng khung hình.
  */

  renderer.shadowMap.autoUpdate = true;
}


/* =========================================
   13. INITIALIZE HERO
========================================= */

export async function startHero() {

  const hero =
    document.getElementById("about");

  const canvas =
    document.getElementById("hero-canvas");

  const fallback =
    document.getElementById("heroFallback");

  /*
    Cỡ chữ Hero từ config.js (FONT). Áp dụng đầu tiên, trước mọi
    bước có thể lỗi (WebGPU, model…) để chữ luôn đúng cỡ.
  */

  applyHeroTypography(hero, FONT);

  const motion = matchMedia(
    "(prefers-reduced-motion: reduce)"
  );

  /*
    WebGPURenderer.
  */

  const renderer =
    new THREE.WebGPURenderer({

      canvas,

      alpha: true,

      antialias: PERF.antialias !== false,

      powerPreference: "high-performance"

    });

  /*
    Chờ renderer hoàn tất initialization.
  */

  await renderer.init();

  configureRenderer(renderer);

  /*
    Tone mapping mặc định (AgX + LOOK.exposure) cho
    rig JS dự phòng. Khi hero_lighting.json hợp lệ,
    LightingLoader gọi colorManagement.apply(...) để
    thay bằng giá trị từ Blender.
  */

  const colorManagement = new ColorManagement(renderer);

  colorManagement.applyFallback(LOOK.exposure);

  /*
    Draco + Meshopt.
  */

  const draco = new DRACOLoader()

    .setDecoderPath(
      "https://cdn.jsdelivr.net/npm/three@0.178.0/" +
      "examples/jsm/libs/draco/gltf/"
    )

    .setWorkerLimit(2);

  const loader = new GLTFLoader()

    .setDRACOLoader(draco)

    .setMeshoptDecoder(MeshoptDecoder);


  /* =========================================
     14. SCENE AND CAMERA
  ========================================= */

  const scene = new THREE.Scene();

  scene.background = null;

  /*
    Cường độ + góc xoay HDRI: HERO.hdriIntensity / HERO.hdriRotation
    (js/hero/config.js). Chỉ có tác dụng khi scene.environment có HDRI.
  */

  scene.environmentIntensity =
    nonNegative(HERO.hdriIntensity, 0.4);

  scene.environmentRotation.set(
    0,
    THREE.MathUtils.degToRad(
      Number.isFinite(HERO.hdriRotation)
        ? HERO.hdriRotation
        : 0
    ),
    0
  );

  const camera =
    new THREE.PerspectiveCamera(
      CAMERA.fov,
      1,
      CAMERA.near,
      CAMERA.far
    );

  camera.position.set(
    0,
    0,
    CAMERA.distance
  );

  camera.lookAt(0, 0, 0);


  /*
    Bloom chọn lọc cho vật liệu Emissive (js/hero/bloom.js).
    mode "auto": chỉ chạy khi scene có vật liệu emissive.
  */

  const bloom = new EmissiveBloom({
    renderer,
    scene,
    camera,
    config: BLOOM
  });


  /* =========================================
     15. LIGHTING SYSTEM

     ShadowManager      chọn + cấu hình bóng (MỘT đèn)
     LightingFallback   rig JS Key/Fill/Rim — bật NGAY từ
                        đầu để scene không bao giờ tối
     LightingLoader     hero_lighting.json → rig Three.js
                        (xem mục 25)
  ========================================= */

  const shadowManager = new ShadowManager({
    SHADOW,
    LOGO,
    debug: LOOK.debug
  });

  const fallbackRig = new LightingFallback({
    scene,
    LOOK,
    LOGO,
    shadowManager
  });

  fallbackRig.activate();

  /*
    Đèn duy nhất được phép đổ bóng.
  */

  let shadowLight = fallbackRig.key;


  /* =========================================
     16. OBJECT GROUPS
  ========================================= */

  const logo = new THREE.Group();

  logo.name = "Main_Logo";

  const satellites = new THREE.Group();

  satellites.name = "Orbiting_Logos";

  scene.add(logo);
  scene.add(satellites);

  satellites.visible = LOOK.showSatellites;


  /* =========================================
     17. RUNTIME STATE
  ========================================= */

  const items = [];

  const variants = new WeakMap();

  let visible = true;

  let failed = false;

  let logoReady = false;

  let paused = false;

  let raf = 0;

  let lastTime = 0;

  let elapsed = 0;

  /*
    Đồng hồ riêng của vệ tinh = elapsed × HERO.submodelSpeed
    (tích phân theo từng khung hình nên đổi tốc độ khi đang chạy
    không làm vệ tinh nhảy vị trí).
  */

  let satTime = 0;

  /* Material + texture dùng chung của sub-model (universal-material.js). */

  let universalMaterial = null;

  /*
    Đồng bộ HERO.submodelEmissiveIntensity → material dùng chung.
    Gọi mỗi khung hình nhưng chỉ làm việc khi giá trị đổi. Bloom chỉ
    được xét lại khi phát sáng bật ↔ tắt (qua 0).
  */

  function syncSubmodelEmissive() {

    if (!universalMaterial?.ready) return;

    const before = universalMaterial.emissiveIntensity;

    const next = nonNegative(HERO.submodelEmissiveIntensity, 1);

    if (!universalMaterial.setEmissiveIntensity(next)) return;

    if ((before > 0) !== (next > 0)) bloom.refresh();

    invalidate();
  }

  /* Đo FPS thực của các khung hình đã render (PERF.logFps). */

  const fpsMeter = fpsLogEnabled(PERF.logFps, location.search)
    ? new FpsMeter({ intervalMs: PERF.fpsInterval })
    : null;

  function logFps(now) {

    const report = fpsMeter.tick(now);

    if (!report) return;

    const dpr = renderer.getPixelRatio();

    const { x, y } = renderer.getSize(new THREE.Vector2());

    const line = formatFps(report, {
      target: PERF.fpsTarget,
      extra:
        `${Math.round(x * dpr)}×${Math.round(y * dpr)}px ` +
        `@${dpr.toFixed(2)}x`
    });

    console[line.level](line.text);
  }

  let pointer = null;

  let lastX = 0;
  let lastY = 0;

  let yaw = 0;
  let pitch = 0;

  let shownYaw = 0;
  let shownPitch = 0;

  /*
    Quán tính (xem INERTIA trong config.js):
      shownVel*  vận tốc của lò xo đuổi theo góc mục tiêu
      spin*      đà quay còn lại sau khi thả tay (rad/s)
      drag*      vận tốc kéo gần nhất (làm mượt) để tạo đà
  */

  let shownVelYaw = 0;
  let shownVelPitch = 0;

  let spinYaw = 0;
  let spinPitch = 0;

  let dragVelYaw = 0;
  let dragVelPitch = 0;

  let lastMoveStamp = 0;

  /* Thông tin lần thả gần nhất (hiển thị ở LookDev getOrbit). */

  let lastRelease = null;

  let orbitWidth = 3.9;

  let portraitScale = 1;
  let logoRadius = LOGO.size * 0.8;

  /*
    Lighting rig import từ hero_lighting.json
    (LightingRig). null khi đang dùng rig JS dự phòng.
  */

  let rig = null;

  /*
    Phép biến đổi (căn giữa + scale)
    của LogoModel.glb, dùng cho lighting rig.
  */

  let resolveLogoFit;

  let rejectLogoFit;

  const logoFitPromise = new Promise(
    (resolve, reject) => {

      resolveLogoFit = resolve;

      rejectLogoFit = reject;
    }
  );

  logoFitPromise.catch(() => {});


  /* =========================================
     18. UPDATE SHADOW PROJECTION + LIGHTING RIG
  ========================================= */

  function updateShadowProjection() {

    /* Chế độ HDRI only: không có đèn nào đổ bóng. */

    if (!shadowLight) return;

    shadowManager.fit(
      shadowLight,
      logoRadius,
      portraitScale
    );
  }

  /*
    Đồng bộ lighting rig với logo.

    Rig JSON dùng cùng phép căn giữa + scale (về LOGO.size)
    như LogoModel.glb, nên vị trí đèn đúng như trong
    Blender và không bị scale hai lần. Rig là con trực tiếp
    của scene: đứng yên khi logo xoay.

    Point/Spot được bù s² (s = scale tổng của model) để độ
    rọi trên logo không đổi; xem LightingRig.update().
  */

  function updateLightingRig() {

    if (!rig) {

      fallbackRig.updateIntensity();

      return;
    }

    rig.update({
      portraitScale,
      lightingScale: LOOK.lightingScale,
      compensateModelScale: LOOK.compensateModelScale
    });
  }

  updateShadowProjection();


  /* =========================================
     19. SATELLITE MATERIAL VARIANTS
  ========================================= */

  function alternateMaterial(source, mode) {

    let cache = variants.get(source);

    if (!cache) {

      cache = {};

      variants.set(source, cache);
    }

    if (cache[mode]) return cache[mode];

    const alpha = {

      side: source.side,

      alphaMap: source.alphaMap || null,

      alphaTest: source.alphaTest || 0,

      transparent: source.transparent,

      opacity: source.opacity,

      depthWrite: source.depthWrite

    };

    if (mode === "metallic") {

      const material =
        new THREE.MeshStandardMaterial({

          ...alpha,

          map:
            usesAlpha(source)
              ? source.map || null
              : null,

          color: 0xc9c6be,

          metalness: 0.98,

          roughness: 0.23,

          envMapIntensity: 1,

          normalMap:
            source.normalMap || null

        });

      if (source.normalScale) {

        material.normalScale.copy(
          source.normalScale
        );

      }

      cache[mode] = material;

    } else if (mode === "normal") {

      cache[mode] =
        new THREE.MeshNormalMaterial({

          side: source.side,

          toneMapped: false

        });

    } else {

      cache[mode] =
        new THREE.MeshBasicMaterial({

          ...alpha,

          map:
            usesAlpha(source)
              ? source.map || null
              : null,

          color: 0xc2d5ff,

          wireframe: true,

          toneMapped: false

        });
    }

    return cache[mode];
  }


  function rollMaterial(item) {

    const choices =
      MODES.filter(mode => mode !== item.mode);

    item.mode =
      choices[
        Math.floor(Math.random() * choices.length)
      ];

    for (const { node, original } of item.meshes) {

      const choose = material => {

        if (
          !material ||
          item.mode === "default" ||
          material.transmission > 0
        ) {
          return material;
        }

        /*
          Material cutout / trong suốt vẫn được giữ nguyên như cũ,
          TRỪ material dùng chung của sub-model: nó cần xoay vòng
          chế độ như các material GLB trước đây. Biến thể cache
          theo material nguồn → chỉ có 3 biến thể cho TẤT CẢ
          sub-model (thay vì 3 biến thể mỗi sub-model).
        */

        if (usesAlpha(material)) {

          if (!isUniversal(material)) return material;

          /* MeshNormalMaterial không cắt được theo alpha. */

          if (item.mode === "normal") return material;
        }

        return alternateMaterial(
          material,
          item.mode
        );
      };

      node.material =
        Array.isArray(original)
          ? original.map(choose)
          : choose(original);

      node.castShadow =
        SHADOW.satelliteCastShadow &&
        item.mode !== "normal" &&
        item.mode !== "wireframe";

      node.receiveShadow =
        SHADOW.satelliteReceiveShadow;

    }
  }


  /* =========================================
     20. RENDER INVALIDATION
  ========================================= */

  function invalidate() {

    if (
      !raf &&
      !failed &&
      visible &&
      !document.hidden
    ) {

      raf = requestAnimationFrame(frame);

    }
  }


  /* =========================================
     21. RESPONSIVE RENDER SIZE
  ========================================= */

  function resize() {

    const width = hero.clientWidth;

    const height = hero.clientHeight;

    if (
      !width ||
      !height ||
      failed
    ) return;

    camera.aspect = width / height;

    const halfHeight =
      Math.tan(
        THREE.MathUtils.degToRad(
          camera.fov / 2
        )
      ) * camera.position.z;

    const halfWidth =
      halfHeight * camera.aspect;

    portraitScale = clamp(
      halfWidth / 2.72,
      0.4,
      1
    );

    orbitWidth = clamp(
      halfWidth * 0.65,
      0.87,
      4.65
    );

    camera.updateProjectionMatrix();

    const dpr = renderPixelRatio();

    if (renderer.getPixelRatio() !== dpr) {

      renderer.setPixelRatio(dpr);

    }

    renderer.setSize(
      width,
      height,
      false
    );

            /*
      Cập nhật lighting rig và shadow frustum
      khi kích thước logo trên mobile thay đổi.
    */

    updateLightingRig();

    updateShadowProjection();

    invalidate();
  }


  /* =========================================
     22. ANIMATION AND RENDER
  ========================================= */

  function frame(now) {

    raf = 0;

    if (
      failed ||
      !visible ||
      document.hidden
    ) {

      lastTime = 0;

      return;
    }

    if (fpsMeter) logFps(now);

    const still =
      motion.matches ||
      paused ||
      !LOOK.autoRotate;

    const dt = lastTime

      ? Math.min(
          (now - lastTime) / 1000,
          0.05
        )

      : 0;

    const autoDt = still ? 0 : dt;

    lastTime = now;

    syncSubmodelEmissive();

    const satSpeed = nonNegative(HERO.submodelSpeed, 1);

    const satDt = autoDt * satSpeed;

    if (logoReady) {
      elapsed += autoDt;
      satTime += satDt;
    }

    const oldYaw = shownYaw;

    const oldPitch = shownPitch;

    const inertial =
      INERTIA.enabled &&
      !motion.matches;

    if (inertial) {

      stepInertia(dt);

    } else {

      /* prefers-reduced-motion / tắt quán tính:
         bám theo tay như phiên bản cũ. */

      const ease = still

        ? 1

        : 1 - Math.exp(
            -15 * Math.max(dt, 0.01)
          );

      shownYaw +=
        (yaw - shownYaw) * ease;

      shownPitch +=
        (pitch - shownPitch) * ease;
    }


    /* ---------------------------------------
       MAIN LOGO
    --------------------------------------- */

    logo.scale.setScalar(portraitScale);

    logo.rotation.set(

      shownPitch * 0.7,

      shownYaw +
        elapsed * LOOK.rotationSpeed,

      0

    );

    logo.position.y =

      LOGO.y +

      Math.sin(
        elapsed * LOGO.floatSpeed
      ) * LOGO.floatAmount;


    /* ---------------------------------------
       ORBITING LOGOS
    --------------------------------------- */

    if (satellites.visible) {

      /* Hệ số nhân từ HERO (js/hero/config.js). */

      const orbitScale = positive(HERO.orbitDiameter, 1);

      const submodelScale = positive(HERO.submodelScale, 1);

      for (const item of items) {

        const phase =

          item.phase +

          satTime * ORBIT.speed +

          shownYaw * 0.73;

        const sin = Math.sin(phase);

        const cos = Math.cos(phase);

        const depth =
          Math.sin(phase + 0.55);

        const radiusZ = depth < 0
          ? ORBIT.rearDepth
          : ORBIT.frontDepth;

        item.spin.position.set(

          cos *
            orbitWidth *
            item.widthScale *
            orbitScale,

          sin *
            ORBIT.height *
            (0.76 + 0.24 * portraitScale) *
            orbitScale +

            LOGO.y +

            item.lift +

            Math.sin(
              satTime * 0.55 +
              item.phase
            ) * 0.095,

          depth *
            radiusZ *
            item.depthScale *
            orbitScale +

            cos *
            shownPitch *
            0.75

        );

        item.spin.scale.setScalar(

          (0.62 + 0.38 * portraitScale) *
            submodelScale

        );

        item.spin.rotation.set(

          item.phase * 0.23 +
            satTime * 0.12 +
            shownPitch * 0.8,

          item.phase +
            satTime * item.spinRate +
            shownYaw * 0.52,

          item.phase * 0.12 +
            satTime * 0.08

        );

        if (LOOK.cycleSatelliteMaterials) {

          item.turnTotal += Math.hypot(

            satDt * 0.12 +
              (shownPitch - oldPitch) * 0.8,

            satDt * item.spinRate +
              (shownYaw - oldYaw) * 0.52,

            satDt * 0.08

          );

          if (item.turnTotal >= item.turnLimit) {

            item.turnTotal = 0;

            item.turnLimit = random(
              1.05,
              2.6
            );

            rollMaterial(item);
          }
        }
      }
    }


    /* ---------------------------------------
       FINAL RENDER
    --------------------------------------- */

    if (logoReady) {

      try {

        bloom.render();

      } catch (error) {

        failed = true;

        canvas.hidden = true;

        fallback.hidden = false;

        console.warn(
          "Hero rendering failed.",
          error
        );

        return;
      }
    }

    if (
      (!still && logoReady) ||
      (inertial && inertiaActive())
    ) {

      invalidate();

    } else {

      lastTime = 0;

    }
  }


  /* =========================================
     22b. INERTIA

     Hai bước mỗi khung hình:

     1. MOMENTUM  — đà quay sau khi thả tay đẩy GÓC MỤC TIÊU
        (yaw / pitch) đi tiếp và tắt dần theo ma sát.
     2. SPRING    — góc hiển thị (shownYaw / shownPitch) đuổi
        theo góc mục tiêu bằng lò xo giảm chấn: tăng tốc và
        dừng từ từ, hơi vượt nhẹ → cảm giác vật nặng.

     Dùng bước con cố định 1/120 s để ổn định số học khi
     khung hình dài hoặc không đều.
  ========================================= */

  const PITCH_LIMIT = 0.48;

  /* Vật lý nằm ở ./inertia.js (thuần, có test). */

  function inertiaState() {

    return {
      yaw,
      pitch,
      shownYaw,
      shownPitch,
      shownVelYaw,
      shownVelPitch,
      spinYaw,
      spinPitch
    };
  }

  function stepInertia(dt) {

    const state = inertiaState();

    advanceInertia(state, dt, INERTIA, {
      dragging: pointer !== null,
      pitchLimit: PITCH_LIMIT
    });

    ({
      yaw,
      pitch,
      shownYaw,
      shownPitch,
      shownVelYaw,
      shownVelPitch,
      spinYaw,
      spinPitch
    } = state);
  }

  /* Còn chuyển động quán tính cần vẽ tiếp? */

  function inertiaActive() {

    return (
      pointer !== null ||
      isInertiaActive(inertiaState())
    );
  }

  function clearInertia() {

    shownVelYaw = 0;
    shownVelPitch = 0;

    spinYaw = 0;
    spinPitch = 0;

    dragVelYaw = 0;
    dragVelPitch = 0;
  }


  /* =========================================
     23. INTERACTION
  ========================================= */

  function adjust(dx, dy) {

    yaw += dx * 0.009;

    pitch = clamp(
      pitch + dy * 0.006,
      -0.48,
      0.48
    );

    invalidate();
  }


  function frontView() {

    paused = true;

    elapsed = 0;


    satTime = 0;

    yaw = 0;
    pitch = 0;

    shownYaw = 0;
    shownPitch = 0;

    clearInertia();

    lastTime = 0;

    invalidate();
  }


  function resetView() {

    paused = false;

    elapsed = 0;


    satTime = 0;

    yaw = 0;
    pitch = 0;

    shownYaw = 0;
    shownPitch = 0;

    clearInertia();

    lastTime = 0;

    satellites.visible =
      LOOK.showSatellites;

    invalidate();
  }


  canvas.addEventListener("pointerdown", event => {

    if (
      event.button !== 0 ||
      pointer !== null
    ) return;

    pointer = event.pointerId;

    lastX = event.clientX;
    lastY = event.clientY;

    /* Chạm vào logo = chặn đà quay đang chạy. */

    spinYaw = 0;
    spinPitch = 0;

    dragVelYaw = 0;
    dragVelPitch = 0;

    lastMoveStamp = event.timeStamp;

    canvas.focus({
      preventScroll: true
    });

    canvas.setPointerCapture(pointer);

    canvas.classList.add("is-dragging");

  });


  canvas.addEventListener("pointermove", event => {

    if (event.pointerId !== pointer) return;

    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;

    /* Vận tốc kéo (rad/s), làm mượt để thả tay ổn định. */

    const dtMove =
      (event.timeStamp - lastMoveStamp) / 1000;

    dragVelYaw = smoothDragVelocity(
      dragVelYaw,
      dx * 0.009,
      dtMove
    );

    dragVelPitch = smoothDragVelocity(
      dragVelPitch,
      dy * 0.006,
      dtMove
    );

    lastMoveStamp = event.timeStamp;

    adjust(dx, dy);

    lastX = event.clientX;
    lastY = event.clientY;

  });


  for (const type of [
    "pointerup",
    "pointercancel",
    "lostpointercapture"
  ]) {

    canvas.addEventListener(type, event => {

      if (event.pointerId !== pointer) return;

      pointer = null;

      canvas.classList.remove("is-dragging");

      /*
        Đà quay: giữ lại vận tốc kéo lúc thả, trừ khi
        người dùng đã dừng tay trước khi thả.
      */

      const held = event.timeStamp - lastMoveStamp;

      lastRelease = {
        heldMs: Math.round(held),
        dragVelYaw: Number(dragVelYaw.toFixed(3))
      };

      if (
        !motion.matches &&
        event.type === "pointerup"
      ) {

        spinYaw = releaseSpin(
          dragVelYaw,
          held,
          INERTIA
        );

        spinPitch = releaseSpin(
          dragVelPitch,
          held,
          INERTIA
        );

        if (spinYaw || spinPitch) invalidate();
      }

      dragVelYaw = 0;
      dragVelPitch = 0;

    });
  }


  canvas.addEventListener("keydown", event => {

    const direction = {

      ArrowLeft: [-28, 0],

      ArrowRight: [28, 0],

      ArrowUp: [0, -28],

      ArrowDown: [0, 28]

    }[event.key];

    if (direction) {

      event.preventDefault();

      adjust(...direction);

      return;
    }

    if (event.repeat) return;

    switch (event.code) {

      case "Space":

        event.preventDefault();

        paused = !paused;

        lastTime = 0;

        invalidate();

        break;

      case "KeyF":

        event.preventDefault();

        frontView();

        break;

      case "KeyR":

        event.preventDefault();

        resetView();

        break;

      case "KeyS":

        event.preventDefault();

        satellites.visible =
          !satellites.visible;

        invalidate();

        break;
    }
  });


  /* =========================================
     24. VISIBILITY AND PERFORMANCE
  ========================================= */

  new ResizeObserver(resize).observe(hero);

  new IntersectionObserver(([entry]) => {

    visible = entry.isIntersecting;

    if (!visible) {

      cancelAnimationFrame(raf);

      raf = 0;

      lastTime = 0;

    } else {

      invalidate();

    }

  }).observe(hero);


  motion.addEventListener("change", () => {

    lastTime = 0;

    invalidate();

  });


  document.addEventListener(
    "visibilitychange",
    () => {

      if (document.hidden) {

        cancelAnimationFrame(raf);

        raf = 0;

        lastTime = 0;

      } else {

        invalidate();

      }
    }
  );


  /* =========================================
     25. LIGHTING PIPELINE  (hero_lighting.json)

     Thành công  → rig Three.js từ Blender; rig JS dự phòng
                   chỉ tắt SAU khi rig JSON sẵn sàng.
     Thất bại    → giữ rig JS Key/Fill/Rim, log lý do cụ thể.

     Chỉ đèn mạnh nhất (độ rọi hiệu dụng lên logo) đổ bóng.
  ========================================= */

  const lighting = new LightingLoader({

    scene,

    renderer,

    colorManagement,

    shadowManager,

    fallback: fallbackRig,

    LOOK,

    LOGO,

    urls: ASSETS.lighting,

    /* Phép căn giữa + scale của LogoModel.glb. */

    getFit: () => logoFitPromise,

    getPortraitScale: () => portraitScale
  });

  async function loadHeroLighting() {

    const result = await lighting.load();

    sources.json = result.source === "json"
      ? {
          ok: true,
          url: result.url,
          lights: result.entries?.length
        }
      : {
          ok: false,
          reason: result.reason ?? "unknown"
        };

    rig = result.rig;

    shadowLight = result.shadowLight;

    updateLightingRig();

    updateShadowProjection();

    invalidate();

    return result;
  }


  /* =========================================
     26. HDRI ENVIRONMENT + CHẾ ĐỘ ÁNH SÁNG

     Hai nguồn độc lập, tải song song:
       hero_hdri.exr        (EXRLoader)  → scene.environment
       hero_lighting.json   (LightingLoader) → rig đèn

     Chế độ cuối cùng (LightingMode.js):
       cả hai OK      → COMBINED   HDRI + đèn JSON
       chỉ một OK     → dùng nguồn tải được
       cả hai lỗi     → FALLBACK   rig JS mặc định (như bản cũ)

     Trạng thái từng file và chế độ đang chạy LUÔN được
     in ra console.
  ========================================= */

  /* Kết quả tải gần nhất của từng nguồn. */

  const sources = {
    hdri: { ok: false, reason: "not loaded" },
    json: { ok: false, reason: "not loaded" }
  };

  let legacyReport = null;

  /* Áp texture HDRI lên scene (dùng cho EXR và HDR cũ). */

  function applyEnvironment(texture) {

    /*
      HDRI là dữ liệu ánh sáng tuyến tính.
      Tuyệt đối không đổi thành sRGB.
    */

    texture.mapping =
      THREE.EquirectangularReflectionMapping;

    texture.colorSpace =
      THREE.LinearSRGBColorSpace;

    scene.environment = texture;

    scene.environmentIntensity =
      nonNegative(HERO.hdriIntensity, 0.4);

    scene.environmentRotation.set(

      0,

      THREE.MathUtils.degToRad(
        Number.isFinite(HERO.hdriRotation)
          ? HERO.hdriRotation
          : 0
      ),

      0

    );

    /*
      Không hiển thị HDRI làm background.
      Giữ nguyên nền sao CSS.
    */

    scene.background = null;
  }

  /* Không bao giờ ném lỗi: trả về trạng thái để chọn chế độ. */

  async function loadEnvironment() {

    try {

      const { texture, url } = await loadHDRI(

        ASSETS.hdri,

        { createLoader: () => new EXRLoader() }

      );

      applyEnvironment(texture);

      sources.hdri = { ok: true, url };

      invalidate();

    } catch (error) {

      scene.environment = null;

      sources.hdri = {
        ok: false,
        reason: error?.message || String(error)
      };
    }

    return sources.hdri;
  }

  /*
    HDR của phiên bản cũ — chỉ khi cả hai nguồn mới đều lỗi,
    để chế độ dự phòng giống phiên bản trước.
  */

  async function loadLegacyEnvironment() {

    const name = "studio_wizja_02_2k.hdr";

    try {

      const { texture, url } = await loadHDRI(

        ASSETS.hdriLegacy,

        { createLoader: () => new RGBELoader() }

      );

      applyEnvironment(texture);

      invalidate();

      return { ok: true, name, url };

    } catch (error) {

      return {
        ok: false,
        name,
        reason: error?.message || String(error)
      };
    }
  }

  /*
    Chốt chế độ ánh sáng sau khi cả hai nguồn đã có kết quả
    (gọi lại sau reloadLighting()).
  */

  async function resolveLighting() {

    const mode = resolveLightingMode(sources);

    legacyReport = null;

    if (mode === LIGHTING_MODE.HDRI_ONLY) {

      if (LOOK.useImportedLighting) {

        /*
          Không có đèn JSON: chỉ HDRI. LightingLoader đã bật lại
          rig JS dự phòng khi JSON lỗi → tắt đi để đúng "chỉ HDRI".
        */

        fallbackRig.deactivate();

        rig = null;

        shadowLight = null;

        lighting.dispose();

      } else {

        /* Người dùng chủ động tắt đèn JSON (LOOK.useImportedLighting
           = false) để dùng rig JS: giữ rig JS cùng HDRI. */

        console.info(
          "[Lighting] LOOK.useImportedLighting = false → " +
          "JS key/fill/rim rig kept together with HDRI."
        );
      }

    } else if (mode === LIGHTING_MODE.FALLBACK) {

      /* Rig JS đã được LightingLoader bật; thêm HDR của bản cũ. */

      legacyReport = await loadLegacyEnvironment();

    } else if (mode === LIGHTING_MODE.JSON_ONLY) {

      /* Đèn JSON, không có HDRI. */

      scene.environment = null;
    }

    printLightingReport(

      buildLightingReport({
        hdri: sources.hdri,
        json: sources.json,
        mode,
        legacy: legacyReport
      })
    );

    updateLightingRig();

    updateShadowProjection();

    invalidate();

    return mode;
  }


  /* =========================================
     27. LOAD MAIN LOGO
  ========================================= */

  async function loadMainLogo() {

    const {
      scene: model
    } = await loader.loadAsync(
      ASSETS.logo
    );

    /*
      Bật self-shadow cho từng mảnh GLB.
    */

    const meshes =
      registerModelMeshes(model, true);

    if (!meshes.length) {

      throw new Error(
        "LogoModel.glb contains no renderable meshes."
      );
    }

    /*
      Chuẩn hóa kích thước logo.
    */

    /*
      HERO.heroScale nhân vào LOGO.size. Làm ở bước chuẩn hóa này
      (không scale group) để phép căn giữa + scale gửi cho lighting
      rig đã gồm heroScale: đèn đi theo model, độ rọi được bù đúng.
    */

    const fitted = fitModel(
      model,
      LOGO.size * positive(HERO.heroScale, 1)
    );

    /*
      Phép biến đổi cho lighting rig.
    */

    resolveLogoFit(fitted.userData.fit);

    /*
      Tính bounding radius trước khi
      đưa vào group có animation.
    */

    logoRadius = getLogoRadius(fitted);

    logo.add(fitted);

    /*
      Shadow camera được thu hẹp
      theo kích thước logo thực tế.
    */

    updateShadowProjection();


    if (LOOK.debug) {

      console.group(
        "PHATARIAN — Main Logo"
      );

      console.log(
        "Meshes:",
        meshes.length
      );

      console.log(
        "Logo radius:",
        logoRadius
      );

      console.log(
        "Self-shadow enabled:",
        meshes.every(({ node }) =>
          node.castShadow &&
          node.receiveShadow
        )
      );

      console.groupEnd();
    }

    return fitted;
  }


  /* =========================================
     28. LOAD ORBITING LOGOS
  ========================================= */

  async function loadSatellites() {

    if (!LOOK.showSatellites) return;

    /*
      UNIVERSAL TEXTURE: ba texture bắt đầu tải ngay, song song với
      việc liệt kê file GLB; chỉ tải MỘT lần cho mọi sub-model.
    */

    const universal = SUBMODEL_MATERIAL.enabled
      ? new UniversalMaterial({
          THREE,
          urls: ASSETS.textures,
          config: {
            ...SUBMODEL_MATERIAL,
            emissiveIntensity:
              nonNegative(HERO.submodelEmissiveIntensity, 1)
          },
          maxAnisotropy:
            renderer.getMaxAnisotropy?.() ?? 1
        })
      : null;

    const texturesReady = universal?.load() ?? null;

    let files = [];

    try {

      const { texture: gltf } = await loadFirstAvailable(
        ASSETS.submodels,
        { label: "sub-model GLB", createLoader: () => loader }
      );

      files = splitSubModels(gltf);

      console.info(
        `Sub-models: ${files.length} object —`,
        files.map(file => file.name).join(", ")
      );

    } catch (error) {

      console.warn("Sub-model GLB failed to load.", error);
    }

    if (!files.length) {

      universal?.dispose();

      return;
    }

    universalMaterial = universal;

    if (universal) await texturesReady;

    for (let index = 0; index < files.length; index++) {

        const file = files[index];

        try {

          const model = file.scene;

          /*
            Tự gán material dùng chung TRƯỚC
            registerModelMeshes để danh sách mesh (và vòng xoay chế
            độ material) tham chiếu material dùng chung.
            Chỉ sub-model; logo chính không đi qua đây.
          */

          universal?.apply(model);

          const meshes =
            registerModelMeshes(model, false);

          if (!meshes.length) continue;

          const densityScale = Math.min(

            1,

            Math.sqrt(
              8 / Math.max(8, files.length)
            )

          );

          const fitted = fitModel(

            model,

            (0.84 + (index % 4) * 0.055) *
              densityScale

          );

          const spin = new THREE.Group();

          spin.name = file.name;

          spin.add(fitted);

          satellites.add(spin);

          items.push({

            spin,

            meshes,

            mode: "default",

            turnTotal: 0,

            turnLimit: random(1.4, 2.6),

            phase:
              index * TAU /
              files.length + 0.27,

            spinRate:
              0.17 +
              (index % 7) * 0.017,

            widthScale: [
              0.93,
              1.08,
              0.86,
              1.02,
              1.13,
              0.96
            ][index % 6],

            depthScale: [
              1,
              0.85,
              1.1,
              0.91,
              1.08,
              0.94
            ][index % 6],

            lift: [
              0.17,
              -0.16,
              0.12,
              -0.17,
              0.14,
              -0.15
            ][index % 6]

          });

          invalidate();

        } catch (error) {

          console.warn(
            `Skipping sub-model ${file.name}.`,
            error
          );
        }
      }

    invalidate();

    if (universal) {

      for (const { level, text } of universal.report()) {

        console[level](text);
      }
    }
  }


  /* =========================================
     29. OPTIONAL LIVE LOOKDEV CONTROLS

     Chỉ kích hoạt khi LOOK.debug = true.

     Có thể tinh chỉnh trực tiếp bằng
     Chrome DevTools Console.
  ========================================= */

  if (LOOK.debug) {

    window.PHATARIAN = {

      renderer,

      scene,

      camera,

      lighting,

      bloom,

      colorManagement,

      shadowManager,

      /* Tham số 3D tập trung (js/hero/config.js). heroScale chỉ
         có hiệu lực lúc nạp model; còn lại đổi tức thì. */

      HERO,

      /* Material + texture dùng chung của sub-model. */

      getUniversalMaterial: () => universalMaterial,

      /* Emissive Intensity của sub-model (HERO.submodelEmissiveIntensity). */

      setSubmodelEmissive(value) {

        if (!Number.isFinite(value)) return;

        HERO.submodelEmissiveIntensity = clamp(value, 0, 20);

        syncSubmodelEmissive();

        invalidate();
      },

      /* Rig JS dự phòng */

      mainLight: fallbackRig.key,

      fillLight: fallbackRig.fill,

      rimLight: fallbackRig.rim,

      getShadowLight: () => shadowLight,

      getLightRig: () => rig?.group ?? null,

      /* Trạng thái quán tính (để tinh chỉnh INERTIA). */

      getOrbit: () => ({
        yaw,
        pitch,
        shownYaw,
        shownPitch,
        spinYaw,
        spinPitch,
        shownVelYaw,
        lastRelease
      }),

      logo,

      satellites,

      setExposure(value) {

        colorManagement.setExposure(value);

        invalidate();
      },

      setEnvironment(value) {

        if (!Number.isFinite(value)) return;

        HERO.hdriIntensity = clamp(value, 0, 3);

        scene.environmentIntensity = HERO.hdriIntensity;

        invalidate();
      },

      setHDRRotation(degrees) {

        if (!Number.isFinite(degrees)) return;

        HERO.hdriRotation = degrees;

        scene.environmentRotation.y =
          THREE.MathUtils.degToRad(degrees);

        invalidate();
      },

      setKeyIntensity(value) {

        if (
          !Number.isFinite(value) ||
          !shadowLight
        ) return;

        shadowLight.intensity =
          Math.max(0, value);

        invalidate();
      },

      setLightingScale(value) {

        if (!Number.isFinite(value)) return;

        LOOK.lightingScale =
          Math.max(0, value);

        updateLightingRig();

        invalidate();
      },

      setShadowBias(value) {

        if (
          !Number.isFinite(value) ||
          !shadowLight?.shadow
        ) return;

        shadowLight.shadow.bias =
          clamp(value, -0.01, 0.01);

        shadowLight.shadow.needsUpdate = true;

        invalidate();
      },

      setNormalBias(value) {

        if (
          !Number.isFinite(value) ||
          !shadowLight?.shadow
        ) return;

        shadowLight.shadow.normalBias =
          clamp(value, 0, 0.2);

        shadowLight.shadow.needsUpdate = true;

        invalidate();
      },

      /* Tải lại hero_lighting.json (sau khi export mới). */

      async reloadLighting() {

        const result = await loadHeroLighting();

        await resolveLighting();

        return result.source;
      },

      frontView,

      resetView,

      invalidate

    };

    console.log(
      "PHATARIAN LookDev controls enabled."
    );
  }


  /* =========================================
     30. STARTUP SEQUENCE

     Chờ logo, HDRI và lighting hoàn tất
     trước khi hiển thị canvas.

     Tránh hiện tượng model trắng hoặc tối
     trong lúc HDRI chưa được tải.
  ========================================= */

  resize();

        /*
    Lighting rig cần phép biến đổi của logo,
    nên hai tác vụ chạy song song và
    loadHeroLighting chờ logoFitPromise.
  */

  const logoTask = loadMainLogo();

  logoTask.catch(rejectLogoFit);

  const results = await Promise.allSettled([

    logoTask,

    loadEnvironment(),

    loadHeroLighting()

  ]);

  /*
    Cả hai nguồn ánh sáng đã có kết quả: chốt chế độ
    (COMBINED / HDRI only / JSON only / FALLBACK) và in báo cáo.
  */

  try {

    await resolveLighting();

  } catch (error) {

    console.warn("[Lighting] mode resolution failed.", error);
  }

  const logoResult = results[0];

  if (logoResult.status === "rejected") {

    failed = true;

    draco.dispose();

    renderer.dispose();

    throw logoResult.reason;
  }

  logoReady = true;

  bloom.refresh();

  canvas.hidden = false;

  fallback.hidden = true;

  elapsed = 0;


  satTime = 0;

  lastTime = 0;

  resize();

  updateShadowProjection();

  invalidate();


  /*
    Tải vệ tinh sau logo chính
    để ưu tiên thời gian hiển thị.
  */

  try {

    await loadSatellites();

    /* Vệ tinh có thể mang vật liệu emissive. */

    bloom.refresh();

    invalidate();

  } finally {

    draco.dispose();

  }
}
