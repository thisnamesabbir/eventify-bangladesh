"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

export function WinterWorld() {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let renderer: THREE.WebGLRenderer;

    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
    } catch {
      host.dataset.fallback = "true";
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setClearColor(0x081827, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x0b2236, 0.018);

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 150);
    camera.position.set(0, 5.5, 21);

    const world = new THREE.Group();
    scene.add(world);

    const iceMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x92d7f4,
      emissive: 0x123c5a,
      emissiveIntensity: 0.18,
      metalness: 0.08,
      roughness: 0.12,
      transmission: 0.28,
      transparent: true,
      opacity: 0.82,
    });

    const mountainMaterial = new THREE.MeshStandardMaterial({
      color: 0x9fb8ca,
      roughness: 0.75,
      metalness: 0.03,
      flatShading: true,
    });

    const distantMountainMaterial = new THREE.MeshStandardMaterial({
      color: 0x55778f,
      roughness: 0.9,
      flatShading: true,
    });

    for (let index = 0; index < 8; index += 1) {
      const height = 4.2 + (index % 3) * 1.15;
      const radius = 5.2 + (index % 2) * 1.4;
      const geometry = new THREE.ConeGeometry(radius, height, 5);
      const mountain = new THREE.Mesh(geometry, index < 3 ? distantMountainMaterial : mountainMaterial);
      mountain.position.set((index - 3.5) * 7.2, -0.5 - height * 0.35, -14 - (index % 2) * 3);
      mountain.rotation.y = index * 0.42;
      world.add(mountain);

      const peakGeometry = new THREE.ConeGeometry(radius * 0.58, height * 0.42, 5);
      const peak = new THREE.Mesh(peakGeometry, new THREE.MeshStandardMaterial({ color: 0xd9edf7, roughness: 0.62, flatShading: true }));
      peak.position.set(mountain.position.x, mountain.position.y + height * 0.42, mountain.position.z + 0.08);
      peak.rotation.y = mountain.rotation.y;
      world.add(peak);
    }

    const crystalGeometry = new THREE.OctahedronGeometry(1.05, 0);
    const crystals: THREE.Mesh[] = [];
    for (let index = 0; index < 5; index += 1) {
      const crystal = new THREE.Mesh(crystalGeometry, iceMaterial.clone());
      crystal.position.set((index - 2) * 5.5, 2.2 + (index % 2) * 1.4, -4 - (index % 3));
      crystal.scale.set(0.45 + (index % 2) * 0.2, 1.2 + (index % 3) * 0.42, 0.45);
      crystal.rotation.z = (index - 2) * 0.08;
      world.add(crystal);
      crystals.push(crystal);
    }

    const isCompact = window.matchMedia("(max-width: 768px)").matches;
    const particleCount = isCompact ? 140 : 260;
    const particlePositions = new Float32Array(particleCount * 3);
    for (let index = 0; index < particleCount; index += 1) {
      particlePositions[index * 3] = (Math.random() - 0.5) * 42;
      particlePositions[index * 3 + 1] = Math.random() * 22 - 3;
      particlePositions[index * 3 + 2] = Math.random() * 22 - 12;
    }
    const particleGeometry = new THREE.BufferGeometry();
    particleGeometry.setAttribute("position", new THREE.BufferAttribute(particlePositions, 3));
    const particleMaterial = new THREE.PointsMaterial({
      color: 0xdff6ff,
      size: isCompact ? 0.065 : 0.055,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const particles = new THREE.Points(particleGeometry, particleMaterial);
    scene.add(particles);

    scene.add(new THREE.HemisphereLight(0xbfe8ff, 0x07111f, 2.2));
    const cyanLight = new THREE.DirectionalLight(0x76cdf1, 2.4);
    cyanLight.position.set(-8, 12, 8);
    scene.add(cyanLight);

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
      crystals.forEach((crystal, index) => {
        crystal.rotation.y = elapsed * (0.08 + index * 0.012) + index;
        crystal.position.y += Math.sin(elapsed * 0.55 + index) * 0.0012;
      });

      if (!reduceMotion) {
        particles.rotation.y = elapsed * 0.006;
        particles.position.y = Math.sin(elapsed * 0.12) * 0.18;
        world.position.x += (pointer.x * 0.34 - world.position.x) * 0.018;
        world.position.y += (-pointer.y * 0.14 - world.position.y) * 0.018;
      }

      camera.lookAt(0, 1.2, -4);
      renderer.render(scene, camera);
      frame = window.requestAnimationFrame(animate);
    };

    if (reduceMotion) {
      renderer.render(scene, camera);
    } else {
      frame = window.requestAnimationFrame(animate);
    }

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onPointerMove);
      resizeObserver.disconnect();
      particleGeometry.dispose();
      particleMaterial.dispose();
      crystalGeometry.dispose();
      iceMaterial.dispose();
      mountainMaterial.dispose();
      distantMountainMaterial.dispose();
      world.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose());
          else object.material.dispose();
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return <div ref={hostRef} className="winter-world" aria-hidden="true" data-fallback="false" />;
}
