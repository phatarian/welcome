/* =========================================
   PHATARIAN — lighting/LightingFallback.js

   Rig JS dự phòng Key / Fill / Rim (giữ nguyên
   thông số art-direct của rig cũ).

   Vòng đời:
     • Được kích hoạt NGAY khi khởi tạo scene, để
       scene không bao giờ rơi vào trạng thái
       không có ánh sáng trong lúc tải JSON.
     • Chỉ bị tắt SAU KHI rig JSON đã khởi tạo
       thành công (deactivate()).
     • Bật lại bằng activate() nếu JSON lỗi.

   Không dùng AmbientLight / HemisphereLight.
========================================= */

import * as THREE from "three/webgpu";


export class LightingFallback {

  constructor({ scene, LOOK, LOGO, shadowManager }) {

    this.scene = scene;

    this.LOOK = LOOK;

    this.LOGO = LOGO;

    this.shadowManager = shadowManager;

    this.active = false;

    this.#build();

  }

  /* ---------------------------------------
     Dựng 3 đèn (chưa thêm vào scene)
  --------------------------------------- */

  #build() {

    const { LOOK, LOGO } = this;

    const target = () => new THREE.Vector3(0, LOGO.y, 0);

    /*
      KEY LIGHT — từ trên, lệch sang bên và phía
      trước; tránh hướng chiếu trùng camera.
    */

    const key = new THREE.DirectionalLight(
      0xfff1df,
      LOOK.keyIntensity * LOOK.lightingScale
    );

    key.name = "Studio_Key_Shadow";

    key.position.set(4.5, 6.5, 5.0);

    key.target.position.copy(target());

    /*
      FILL LIGHT — chỉ nâng nhẹ vùng tối, không
      bố trí từ dưới lên.
    */

    const fill = new THREE.DirectionalLight(
      0xc8d7ff,
      LOOK.fillIntensity * LOOK.lightingScale
    );

    fill.name = "Studio_Fill";

    fill.position.set(-5, 2, 3);

    fill.target.position.copy(target());

    fill.castShadow = false;

    /*
      RIM LIGHT — tách silhouette khỏi nền tối.
    */

    const rim = new THREE.DirectionalLight(
      0xe3ebff,
      LOOK.rimIntensity * LOOK.lightingScale
    );

    rim.name = "Studio_Rim";

    rim.position.set(-1, 4.5, -6);

    rim.target.position.copy(target());

    rim.castShadow = false;

    this.key = key;

    this.fill = fill;

    this.rim = rim;

    this.lights = [key, fill, rim];

  }

  /* ---------------------------------------
     Bật rig (idempotent)
  --------------------------------------- */

  activate() {

    for (const light of this.lights) {

      light.visible = true;

      if (!light.parent) {

        this.scene.add(light, light.target);
      }
    }

    this.shadowManager.configure(this.key);

    this.fill.castShadow = false;

    this.rim.castShadow = false;

    this.active = true;

    this.updateIntensity();

  }

  /* ---------------------------------------
     Tắt rig — chỉ gọi sau khi rig JSON sẵn sàng
  --------------------------------------- */

  deactivate() {

    for (const light of this.lights) {

      light.castShadow = false;

      light.visible = false;

      this.scene.remove(light, light.target);
    }

    this.active = false;

  }

  /* LOOK.lightingScale là hệ số tổng duy nhất. */

  updateIntensity() {

    const { LOOK } = this;

    const scale = Math.max(0, LOOK.lightingScale);

    this.key.intensity = LOOK.keyIntensity * scale;

    this.fill.intensity = LOOK.fillIntensity * scale;

    this.rim.intensity = LOOK.rimIntensity * scale;

  }

  dispose() {

    this.deactivate();

    for (const light of this.lights) {

      light.shadow?.dispose?.();

      light.dispose?.();
    }

  }

}
