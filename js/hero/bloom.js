/* =========================================
   PHATARIAN — hero/bloom.js

   Bloom CHỌN LỌC cho vật liệu có Emissive.

   Kỹ thuật (Three.js r178, WebGPURenderer):

     scene pass (MRT)  ─┬─ output     màu cuối cùng
                        └─ emissive   chỉ phần Emissive
                                          │
                                       bloom()
                                          │
     output + bloom  →  alpha  →  tone mapping + sRGB
                                  (PostProcessing)

   • Bloom chỉ đọc kênh emissive: highlight phản chiếu,
     HDRI hay đèn KHÔNG bị bloom.
   • Tone mapping / exposure vẫn là của ColorManagement
     (PostProcessing đọc renderer.toneMapping ở bước cuối).
   • Canvas trong suốt: alpha của quầng sáng được bổ sung
     để glow hiện cả trên nền trang (không bị cắt ở biên
     model).

   LƯU Ý (Three.js r178): scene pass dùng CAMERA RIÊNG (bản sao
   được đồng bộ mỗi khung hình). Nếu dùng chung camera với
   renderer.render() trực tiếp, chuyển từ render trực tiếp sang
   pipeline MRT sẽ bị lỗi "Active draw buffers with missing
   fragment shader outputs" và model biến mất (đã tái hiện
   trên backend WebGL2; RenderObject được chia sẻ theo
   scene + camera).

   mode "auto": chỉ dựng pipeline khi scene có vật liệu
   emissive; không có thì render trực tiếp như trước,
   không tốn thêm GPU.

   Mọi lỗi pipeline → tự tắt bloom và quay về render trực
   tiếp (Hero không bao giờ mất hình vì bloom).
========================================= */

import * as THREE from "three/webgpu";

import { pass, mrt, output, emissive, vec4 } from "three/tsl";

import { bloom } from "three/addons/tsl/display/BloomNode.js";


/* =========================================
   1. PHÁT HIỆN VẬT LIỆU EMISSIVE
========================================= */

export function materialIsEmissive(material) {

  const list = Array.isArray(material) ? material : [material];

  return list.some(m => {

    if (!m || m.visible === false) return false;

    /* Node tùy biến: coi như có emissive. */

    if (m.emissiveNode) return true;

    const intensity = m.emissiveIntensity ?? 1;

    if (!(intensity > 0)) return false;

    if (m.emissiveMap) return true;

    const color = m.emissive;

    return Boolean(color) && color.r + color.g + color.b > 0;
  });
}

export function sceneHasEmissive(root) {

  let found = false;

  root.traverse(object => {

    if (found || !object.isMesh || object.visible === false) return;

    if (materialIsEmissive(object.material)) found = true;
  });

  return found;
}


/* =========================================
   2. PIPELINE
========================================= */

export class EmissiveBloom {

  /*
    renderer, scene, camera
    config   BLOOM (config.js)
  */
  constructor({ renderer, scene, camera, config }) {

    this.renderer = renderer;

    this.scene = scene;

    this.camera = camera;

    this.config = config;

    this.narrow = matchMedia(
      "(max-width: 650px), (pointer: coarse)"
    );

    this.active = false;

    /* Giữ pipeline bật dù lúc này chưa vật liệu nào phát sáng. */

    this.keepOn = false;

    this.disabled = config.mode === "off";

    this.processing = null;

    this.bloomNode = null;

    this.passCamera = null;

    this.lastTone = null;

  }

  /* Gọi sau khi model / vật liệu thay đổi (logo, vệ tinh…). */

  refresh() {

    if (this.disabled || this.config.mode === "off") {

      this.active = false;

      return false;
    }

    const wanted =
      this.config.mode === "on" ||
      this.keepOn ||
      sceneHasEmissive(this.scene);

    if (wanted && !this.processing) {

      try {

        this.#build();

      } catch (error) {

        this.#fail(error);

        return false;
      }
    }

    if (wanted !== this.active) {

      this.active = wanted;

      console.log(
        wanted
          ? "✨ Bloom: emissive materials found → bloom ON"
          : "Bloom: no emissive materials → bloom OFF"
      );
    }

    this.#applyStrength();

    return this.active;
  }

  #build() {

    const { renderer, scene, camera, config } = this;

    /* Camera riêng cho scene pass (xem ghi chú đầu file). */

    this.passCamera = camera.clone();

    const scenePass = pass(scene, this.passCamera);

    /* output = ảnh cuối; emissive = chỉ phần Emissive. */

    scenePass.setMRT(mrt({ output, emissive }));

    const color = scenePass.getTextureNode("output");

    const emissivePass = scenePass.getTextureNode("emissive");

    this.bloomNode = bloom(
      emissivePass,
      config.strength,
      config.radius,
      config.threshold
    );

    const glow = this.bloomNode.rgb;

    /*
      Canvas trong suốt: nơi chỉ có glow (ngoài biên model)
      cần alpha > 0, nếu không quầng sáng bị ẩn. Alpha của
      glow lấy theo kênh sáng nhất, chặn ở 1.
    */

    const glowAlpha = glow.r
      .max(glow.g)
      .max(glow.b)
      .saturate();

    this.processing = new THREE.PostProcessing(renderer);

    this.processing.outputNode = vec4(
      color.rgb.add(glow),
      color.a.max(glowAlpha)
    );

    this.lastTone = null;
  }

  /* Camera của pass luôn giống camera của Hero. */
  #syncCamera() {

    this.passCamera.copy(this.camera, false);

    this.passCamera.updateMatrixWorld(true);
  }

  #applyStrength() {

    if (!this.bloomNode) return;

    const { config } = this;

    this.bloomNode.strength.value =
      config.strength *
      (this.narrow.matches ? config.mobileStrength : 1);

    this.bloomNode.radius.value = config.radius;

    this.bloomNode.threshold.value = config.threshold;
  }

  /* Thay cho renderer.render(scene, camera). */
  render() {

    if (!this.active || !this.processing) {

      this.renderer.render(this.scene, this.camera);

      return;
    }

    try {

      /* Tone mapping đổi (ColorManagement) → dựng lại bước
         output của PostProcessing. */

      const tone =
        `${this.renderer.toneMapping}|` +
        `${this.renderer.outputColorSpace}`;

      if (tone !== this.lastTone) {

        this.lastTone = tone;

        this.processing.needsUpdate = true;
      }

      this.#syncCamera();

      this.processing.render();

    } catch (error) {

      this.#fail(error);

      this.renderer.render(this.scene, this.camera);
    }
  }

  #fail(error) {

    console.warn(
      "Bloom failed → rendering directly without bloom.",
      error
    );

    this.disabled = true;

    this.active = false;

    this.processing?.dispose?.();

    this.processing = null;

    this.passCamera = null;
  }

  dispose() {

    this.processing?.dispose?.();

    this.processing = null;

    this.bloomNode?.dispose?.();

    this.bloomNode = null;

    this.passCamera = null;

    this.active = false;
  }

}
