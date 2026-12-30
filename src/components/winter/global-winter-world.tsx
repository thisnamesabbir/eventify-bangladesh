"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

function SnowLayer(count: number, size: number, opacity: number, depth: number) {
  const positions = new Float32Array(count * 3);
  const speeds = new Float32Array(count);
  for (let index = 0; index < count; index += 1) {
    positions[index * 3] = (Math.random() - 0.5) * 70;
    positions[index * 3 + 1] = Math.random() * 34 - 8;
    positions[index * 3 + 2] = -depth + Math.random() * 28;
    speeds[index] = 0.018 + Math.random() * 0.055;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: 0xf3fbff,
    size,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  return { points, geometry, material, speeds };
}

export function GlobalWinterWorld() {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
    } catch {
      host.dataset.fallback = "true";
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setClearColor(0x061827, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x09233a, 0.012);

    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 180);
    camera.position.set(0, 7.2, 27);

    const world = new THREE.Group();
    scene.add(world);

    const distantIce = new THREE.MeshStandardMaterial({ color: 0x7292a8, roughness: 0.82, flatShading: true });
    const mountainIce = new THREE.MeshStandardMaterial({ color: 0xb5cbd8, roughness: 0.68, flatShading: true });
    const snowIce = new THREE.MeshStandardMaterial({ color: 0xeaf6fb, roughness: 0.58, flatShading: true });

    for (let index = 0; index < 15; index += 1) {
      const height = 5.5 + (index % 5) * 1.15;
      const radius = 5.4 + (index % 4) * 0.8;
      const mountain = new THREE.Mesh(
        new THREE.ConeGeometry(radius, height, 7),
        index < 5 ? distantIce : index % 3 === 0 ? mountainIce : snowIce,
      );
      mountain.position.set((index - 7) * 5.8, -2.1 - height * 0.22, -21 - (index % 4) * 3.2);
      mountain.rotation.y = index * 0.19;
      world.add(mountain);
    }

    const lake = new THREE.Mesh(
      new THREE.CircleGeometry(21, 48),
      new THREE.MeshPhysicalMaterial({
        color: 0x79bdd5,
        emissive: 0x0b3b58,
        emissiveIntensity: 0.28,
        metalness: 0.18,
        roughness: 0.08,
        transmission: 0.18,
        transparent: true,
        opacity: 0.56,
      }),
    );
    lake.rotation.x = -Math.PI / 2;
    lake.position.set(0, -5.2, -2);
    world.add(lake);

    const pineTrunkMaterial = new THREE.MeshStandardMaterial({ color: 0x4b382e, roughness: 0.9 });
    const pineMaterial = new THREE.MeshStandardMaterial({ color: 0x1d5a50, roughness: 0.72, flatShading: true });
    const pineSnowMaterial = new THREE.MeshStandardMaterial({ color: 0xe8f3f5, roughness: 0.78, flatShading: true });

    for (let index = 0; index < 34; index += 1) {
      const side = index % 2 === 0 ? -1 : 1;
      const x = side * (9 + Math.random() * 20);
      const z = -5 - Math.random() * 18;
      const scale = 0.72 + Math.random() * 0.9;

      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * scale, 0.16 * scale, 2.2 * scale, 7), pineTrunkMaterial);
      trunk.position.set(x, -4 + 1.1 * scale, z);
      world.add(trunk);

      for (let tier = 0; tier < 3; tier += 1) {
        const foliage = new THREE.Mesh(new THREE.ConeGeometry((1.15 - tier * 0.19) * scale, 2.1 * scale, 8), tier === 0 ? pineSnowMaterial : pineMaterial);
        foliage.position.set(x, -2.9 + tier * 1.05 * scale, z);
        world.add(foliage);
      }
    }

    const crystalMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x98def5,
      emissive: 0x1d6688,
      emissiveIntensity: 0.22,
      roughness: 0.08,
      metalness: 0.05,
      transmission: 0.36,
      transparent: true,
      opacity: 0.86,
    });
    const crystals: THREE.Mesh[] = [];
    for (let index = 0; index < 7; index += 1) {
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.75 + (index % 3) * 0.22, 0), crystalMaterial.clone());
      crystal.position.set((index - 3) * 5.2, -2.7 + (index % 2) * 0.7, 2 + (index % 3));
      crystal.scale.set(0.62, 1.8 + (index % 3) * 0.5, 0.62);
      crystal.rotation.z = (index - 3) * 0.08;
      world.add(crystal);
      crystals.push(crystal);
    }

    const decoratedTrees: THREE.Group[] = [];
    for (const x of [-20, 18]) {
      const tree = new THREE.Group();
      for (let tier = 0; tier < 4; tier += 1) {
        const foliage = new THREE.Mesh(new THREE.ConeGeometry(2.5 - tier * 0.42, 3.2, 10), pineMaterial);
        foliage.position.y = -1 + tier * 1.9;
        tree.add(foliage);
      }
      const ornamentMaterial = new THREE.MeshStandardMaterial({ color: 0xd8aa63, emissive: 0x8d5d24, emissiveIntensity: 0.7, roughness: 0.28 });
      for (let ornament = 0; ornament < 8; ornament += 1) {
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), ornamentMaterial);
        const angle = ornament * 0.78;
        ball.position.set(Math.cos(angle) * (1.15 + (ornament % 3) * 0.28), -0.5 + ornament * 0.65, Math.sin(angle) * 0.7);
        tree.add(ball);
      }
      tree.position.set(x, -3.5, -9);
      tree.scale.setScalar(0.95);
      world.add(tree);
      decoratedTrees.push(tree);
    }

    const sleigh = new THREE.Group();
    const sleighWood = new THREE.MeshStandardMaterial({ color: 0x9f2f2f, roughness: 0.38, metalness: 0.08 });
    const sleighGold = new THREE.MeshStandardMaterial({ color: 0xe1b96a, emissive: 0x5e3d13, emissiveIntensity: 0.18, roughness: 0.3 });
    const sleighBody = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.7, 1.45), sleighWood);
    sleighBody.position.y = 0.15;
    sleigh.add(sleighBody);
    const runnerGeometry = new THREE.TorusGeometry(2.0, 0.055, 6, 24, Math.PI);
    for (const z of [-0.78, 0.78]) {
      const runner = new THREE.Mesh(runnerGeometry, sleighGold);
      runner.rotation.z = Math.PI;
      runner.position.set(-0.15, -0.55, z);
      sleigh.add(runner);
    }

    const santa = new THREE.Group();
    const santaRed = new THREE.MeshStandardMaterial({ color: 0xb92f37, roughness: 0.62 });
    const santaSkin = new THREE.MeshStandardMaterial({ color: 0xe7ba98, roughness: 0.7 });
    const santaWhite = new THREE.MeshStandardMaterial({ color: 0xf7f7ef, roughness: 0.78 });
    const santaBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.55, 0.72, 6, 10), santaRed);
    santaBody.position.set(-0.75, 1.15, 0);
    santa.add(santaBody);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 12), santaSkin);
    head.position.set(-0.75, 2.05, 0);
    santa.add(head);
    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.75, 10), santaWhite);
    beard.position.set(-0.75, 1.72, 0.22);
    santa.add(beard);
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.78, 10), santaRed);
    hat.position.set(-0.75, 2.48, 0);
    hat.rotation.z = -0.24;
    santa.add(hat);
    const hatTip = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), santaWhite);
    hatTip.position.set(-0.92, 2.82, 0);
    santa.add(hatTip);
    sleigh.add(santa);

    const reindeer: THREE.Group[] = [];
    for (let index = 0; index < 3; index += 1) {
      const deer = new THREE.Group();
      const deerBrown = new THREE.MeshStandardMaterial({ color: 0x9a6947, roughness: 0.78 });
      const deerBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.78, 5, 8), deerBrown);
      deerBody.rotation.z = Math.PI / 2;
      deer.add(deerBody);
      const deerHead = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), deerBrown);
      deerHead.position.set(0.72, 0.22, 0);
      deer.add(deerHead);
      for (const side of [-0.12, 0.12]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.75, 6), deerBrown);
        leg.position.set(side, -0.55, side * 3);
        deer.add(leg);
        const antler = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.54, 5), sleighGold);
        antler.position.set(0.75, 0.68, side * 3);
        antler.rotation.z = side * 2.4;
        deer.add(antler);
      }
      deer.position.set(-5.2 - index * 1.9, 0.15, (index - 1) * 0.18);
      deer.scale.setScalar(index === 1 ? 0.92 : 0.82);
      sleigh.add(deer);
      reindeer.push(deer);
    }
    world.add(sleigh);

    const snowLayers = [
      SnowLayer(window.matchMedia("(max-width: 768px)").matches ? 220 : 420, 0.075, 0.78, 6),
      SnowLayer(window.matchMedia("(max-width: 768px)").matches ? 150 : 280, 0.14, 0.55, 18),
      SnowLayer(window.matchMedia("(max-width: 768px)").matches ? 90 : 170, 0.23, 0.38, 34),
    ];
    snowLayers.forEach((layer) => scene.add(layer.points));

    scene.add(new THREE.HemisphereLight(0xaedfff, 0x07111d, 2.6));
    const moonLight = new THREE.DirectionalLight(0xbfeeff, 2.4);
    moonLight.position.set(-12, 18, 10);
    scene.add(moonLight);

    const warmLight = new THREE.PointLight(0xf0c27a, 5.2, 18);
    warmLight.position.set(18, 1.5, -4);
    scene.add(warmLight);

    const pointer = { x: 0, y: 0 };
    const onPointerMove = (event: PointerEvent) => {
      pointer.x = (event.clientX / window.innerWidth - 0.5) * 2;
      pointer.y = (event.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    const resize = () => {
      const width = host.clientWidth;
      const height = host.clientHeight;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(host);

    let frame = 0;
    const startedAt = performance.now();
    const animate = () => {
      const elapsed = (performance.now() - startedAt) / 1000;

      snowLayers.forEach((layer, layerIndex) => {
        const positions = layer.geometry.attributes.position.array as Float32Array;
        for (let index = 0; index < positions.length / 3; index += 1) {
          positions[index * 3 + 1] -= layer.speeds[index] * (1.1 + layerIndex * 0.42);
          positions[index * 3] += Math.sin(elapsed * 0.35 + index) * 0.0018 * (layerIndex + 1);
          if (positions[index * 3 + 1] < -8) {
            positions[index * 3 + 1] = 26;
            positions[index * 3] = (Math.random() - 0.5) * 70;
          }
        }
        layer.geometry.attributes.position.needsUpdate = true;
        layer.points.rotation.y = elapsed * (0.0015 + layerIndex * 0.001);
      });

      if (!reducedMotion) {
        crystals.forEach((crystal, index) => {
          crystal.rotation.y = elapsed * (0.12 + index * 0.008);
          crystal.position.y += Math.sin(elapsed * 0.55 + index) * 0.0008;
        });
        decoratedTrees.forEach((tree, index) => {
          tree.rotation.z = Math.sin(elapsed * 0.22 + index) * 0.012;
        });
        reindeer.forEach((deer, index) => {
          deer.position.y = 0.15 + Math.sin(elapsed * 3.4 + index) * 0.07;
          deer.rotation.z = Math.sin(elapsed * 2.2 + index) * 0.035;
        });

        const cycle = (elapsed % 24) / 24;
        const active = cycle > 0.68;
        sleigh.visible = active;
        if (active) {
          const local = (cycle - 0.68) / 0.32;
          sleigh.position.set(-34 + local * 68, 10 + Math.sin(local * Math.PI) * 2.2, -12);
          sleigh.rotation.z = Math.sin(local * Math.PI) * 0.04;
          santa.rotation.z = Math.sin(elapsed * 1.4) * 0.025;
        }

        world.position.x += (pointer.x * 0.28 - world.position.x) * 0.012;
        world.position.y += (-pointer.y * 0.11 - world.position.y) * 0.012;
      } else {
        sleigh.visible = false;
      }

      camera.lookAt(0, 0.2, -5);
      renderer.render(scene, camera);
      frame = window.requestAnimationFrame(animate);
    };

    sleigh.visible = false;
    if (reducedMotion) renderer.render(scene, camera);
    else frame = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onPointerMove);
      resizeObserver.disconnect();
      snowLayers.forEach((layer) => {
        layer.geometry.dispose();
        layer.material.dispose();
      });
      world.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose());
          else object.material.dispose();
        }
      });
      distantIce.dispose();
      mountainIce.dispose();
      snowIce.dispose();
      pineTrunkMaterial.dispose();
      pineMaterial.dispose();
      pineSnowMaterial.dispose();
      crystalMaterial.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return <div ref={hostRef} className="winter-world-enchanted" aria-hidden="true" data-fallback="false" />;
}
