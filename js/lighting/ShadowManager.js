/* =========================================
   PHATARIAN — lighting/ShadowManager.js

   Chỉ MỘT nguồn sáng được castShadow = true.

   Quy trình chọn:
     1. Bỏ qua RectAreaLight (không đổ bóng) và
        SpotLight dùng để xấp xỉ AREA.
     2. Lấy Point / Spot / Directional hợp lệ.
     3. So sánh độ rọi hiệu dụng lên logo (đã quy
        đổi; candela và lux được quy về cùng một
        đại lượng độ rọi nên so sánh được).
     4. Nguồn mạnh nhất đổ bóng, còn lại false.

   Tối ưu: shadow camera bám sát bán kính logo,
   shadow map nhỏ hơn trên mobile, PointLight dùng
   cube map nên bị giảm thêm.
========================================= */

import * as THREE from "three/webgpu";

import { illuminanceAt } from "./LightConverter.js";


export class ShadowManager {

  constructor({ SHADOW, LOGO, debug = false }) {

    this.SHADOW = SHADOW;

    this.LOGO = LOGO;

    this.debug = debug;

    this.mobile = matchMedia(
      "(max-width: 650px), (pointer: coarse)"
    );

  }


  /* ---------------------------------------
     Kích thước shadow map
  --------------------------------------- */

  mapSizeFor(light) {

    const { SHADOW } = this;

    const base = this.mobile.matches
      ? Math.min(SHADOW.mapSize, SHADOW.mobileMapSize)
      : SHADOW.mapSize;

    return light.isPointLight
      ? Math.min(base, 1024)
      : base;
  }


  /* ---------------------------------------
     Bật + cấu hình bóng cho MỘT đèn
  --------------------------------------- */

  configure(light) {

    if (!light?.shadow) return;

    const { SHADOW } = this;

    light.castShadow = SHADOW.enabled;

    const shadow = light.shadow;

    const size = this.mapSizeFor(light);

    shadow.mapSize.set(size, size);

    shadow.bias = SHADOW.bias;

    shadow.normalBias = SHADOW.normalBias;

    shadow.radius = SHADOW.radius;

    shadow.autoUpdate = true;

    shadow.needsUpdate = true;
  }

  /* Tắt bóng cho mọi đèn trong danh sách. */
  disableAll(lights) {

    for (const light of lights) {

      if (light) light.castShadow = false;
    }
  }


  /* ---------------------------------------
     Chọn đèn đổ bóng

     entries: [{ light, type, record?, base, ... }]
     center: Vector3 (tâm logo, không gian scene)

     Phải gọi SAU khi LightingRig.update() để
     getWorldPosition trả về vị trí scene thật.
  --------------------------------------- */

  select(entries, center) {

    const point = center.toArray();

    const world = new THREE.Vector3();

    const candidates = [];

    for (const entry of entries) {

      entry.light.castShadow = false;

      if (
        !entry.canCastShadow ||
        !entry.light.shadow
      ) continue;

      const { light } = entry;

      light.updateWorldMatrix(true, false);

      let value;

      if (light.isDirectionalLight) {

        value = light.intensity;

      } else {

        light.getWorldPosition(world);

        const record = {

          type: entry.type,

          position: world.toArray(),

          direction: entry.record?.direction ?? [0, 0, -1],

          angle: light.angle
        };

        /* direction trong không gian scene (Group chỉ
           scale đều, không xoay) nên dùng nguyên. */

        value = illuminanceAt(
          record,
          light.intensity,
          point
        );
      }

      if (Number.isFinite(value) && value > 0) {

        candidates.push({ entry, value });
      }
    }

    candidates.sort((a, b) => b.value - a.value);

    const winner = candidates[0]?.entry ?? null;

    if (winner) this.configure(winner.light);

    return {

      entry: winner,

      ranking: candidates.map(({ entry, value }) => ({
        name: entry.name,
        illuminance: value
      }))
    };
  }


  /* ---------------------------------------
     Đặt object theo tọa độ thế giới
     (bất kể parent là Scene hay Lighting Group)
  --------------------------------------- */

  static setWorldPosition(object, worldPosition) {

    if (object.parent) {

      object.parent.updateWorldMatrix(true, false);

      object.position.copy(
        object.parent.worldToLocal(
          worldPosition.clone()
        )
      );

    } else {

      object.position.copy(worldPosition);
    }

    object.updateWorldMatrix(true, false);
  }


  /* ---------------------------------------
     Shadow camera cho Sun (Directional)

     Chỉ HƯỚNG của đèn Sun có ý nghĩa; vị trí
     được dời để shadow camera luôn bao phủ
     logo. Bán kính cố định → không shadow
     swimming.
  --------------------------------------- */

  fitDirectional(light, logoRadius, portraitScale = 1) {

    if (!light?.isDirectionalLight) return;

    const { SHADOW, LOGO } = this;

    const shadow = light.shadow;

    const camera = shadow.camera;

    const center = new THREE.Vector3(0, LOGO.y, 0);

    light.updateWorldMatrix(true, false);

    light.target.updateWorldMatrix(true, false);

    /* Hướng từ tâm tới đèn (không gian thế giới). */

    const direction = light
      .getWorldPosition(new THREE.Vector3())
      .sub(
        light.target.getWorldPosition(
          new THREE.Vector3()
        )
      );

    if (direction.lengthSq() < 1e-8) {

      direction.set(4, 5, 6);
    }

    direction.normalize();

    const radius =
      logoRadius * portraitScale +
      SHADOW.padding +
      SHADOW.floatMargin;

    const distance = Math.max(
      SHADOW.lightDistance,
      radius + 2
    );

    ShadowManager.setWorldPosition(
      light.target,
      center
    );

    ShadowManager.setWorldPosition(
      light,
      center.clone().addScaledVector(direction, distance)
    );

    camera.left = -radius;
    camera.right = radius;

    camera.top = radius;
    camera.bottom = -radius;

    camera.near = Math.max(
      0.05,
      distance - radius - 0.25
    );

    camera.far = distance + radius + 0.25;

    camera.updateProjectionMatrix();

    shadow.needsUpdate = true;

    if (this.debug) {

      console.table({

        shadowMap: shadow.mapSize.x,

        shadowRadius: radius.toFixed(3),

        worldUnitsPerTexel:
          ((radius * 2) / shadow.mapSize.x).toFixed(6),

        near: camera.near.toFixed(3),

        far: camera.far.toFixed(3),

        bias: shadow.bias,

        normalBias: shadow.normalBias
      });
    }
  }


  /* ---------------------------------------
     Shadow cho Spot / Point: chỉ thu hẹp
     near / far quanh logo.
  --------------------------------------- */

  fitLocal(light, logoRadius, portraitScale = 1) {

    if (
      !light?.shadow ||
      light.isDirectionalLight
    ) return;

    const { SHADOW, LOGO } = this;

    light.updateWorldMatrix(true, false);

    const center = new THREE.Vector3(0, LOGO.y, 0);

    const distance = light
      .getWorldPosition(new THREE.Vector3())
      .distanceTo(center);

    const radius =
      logoRadius * portraitScale +
      SHADOW.padding +
      SHADOW.floatMargin;

    const camera = light.shadow.camera;

    camera.near = Math.max(
      0.05,
      distance - radius - 0.25
    );

    camera.far = Math.max(
      camera.near + 1,
      distance + radius + 0.25
    );

    camera.updateProjectionMatrix();

    light.shadow.needsUpdate = true;
  }

  /* Điểm vào duy nhất cho hero.js */
  fit(light, logoRadius, portraitScale = 1) {

    if (!light) return;

    if (light.isDirectionalLight) {

      this.fitDirectional(light, logoRadius, portraitScale);

    } else {

      this.fitLocal(light, logoRadius, portraitScale);
    }
  }

}
