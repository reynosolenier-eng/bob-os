"use client";

import { useEffect, useRef, useCallback } from "react";
import type * as THREE_T from "three";
import type { BobData } from "@/lib/types";
import { bal } from "@/lib/engine";

interface Props {
  data: BobData;
  ripple?: boolean;
  className?: string;
}

export default function NeuralSphere({ data, ripple, className }: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number>(0);
  const mouseRef = useRef({ x: 0, y: 0, tx: 0, ty: 0 });
  const rippleSpring = useRef({ scale: 1, target: 1 });
  const disposedRef = useRef(false);

  // Trigger ripple spring on prop change
  useEffect(() => {
    rippleSpring.current.target = 1.055;
    const t = setTimeout(() => { rippleSpring.current.target = 1.0; }, 380);
    return () => clearTimeout(t);
  }, [ripple]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || typeof window === "undefined") return;
    disposedRef.current = false;

    (async () => {
      const THREE = await import("three");
      if (disposedRef.current || !mount) return;

      const W = mount.clientWidth || 300;
      const H = mount.clientHeight || 300;

      // ── Renderer ──
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(W, H);
      renderer.setClearColor(0x000000, 0);
      mount.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(42, W / H, 0.1, 100);
      camera.position.z = 3.6;

      // ── Lights ──
      scene.add(new THREE.AmbientLight(0x0a1628, 1.8));
      const cyLight = new THREE.PointLight(0x3ec5f0, 3.5, 14);
      cyLight.position.set(2, 2, 2);
      scene.add(cyLight);
      const goldLight = new THREE.PointLight(0xf0b429, 2.5, 12);
      goldLight.position.set(-2, -1, 1.5);
      scene.add(goldLight);
      const rimLight = new THREE.PointLight(0x3ec5f0, 1.2, 8);
      rimLight.position.set(0, -2, -2);
      scene.add(rimLight);

      // ── Main rotation group ──
      const rotGroup = new THREE.Group();
      scene.add(rotGroup);

      // ── Outer glass sphere ──
      const outerGeo = new THREE.SphereGeometry(1.01, 72, 72);
      const outerMat = new THREE.MeshPhysicalMaterial({
        color: 0x0d1f3c,
        transparent: true,
        opacity: 0.14,
        metalness: 0.55,
        roughness: 0.06,
        envMapIntensity: 0.8,
        side: THREE.FrontSide,
      });
      rotGroup.add(new THREE.Mesh(outerGeo, outerMat));

      // ── Inner dark fill (depth) ──
      const innerFillMat = new THREE.MeshBasicMaterial({
        color: 0x03060d,
        transparent: true,
        opacity: 0.88,
        side: THREE.BackSide,
      });
      rotGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.97, 32, 32), innerFillMat));

      // ── Holographic wireframe shell (counter-rotates independently) ──
      const wireShell = new THREE.Mesh(
        new THREE.SphereGeometry(1.05, 16, 8),
        new THREE.MeshBasicMaterial({ color: 0x3ec5f0, wireframe: true, transparent: true, opacity: 0.055 })
      );
      scene.add(wireShell);

      // ── Equatorial rings ──
      const ringAngles = [Math.PI / 2, Math.PI / 3, Math.PI / 7];
      const ringColors = [0xf0b429, 0x3ec5f0, 0x3ec5f0];
      const ringOpacity = [0.65, 0.32, 0.18];
      ringAngles.forEach((angle, i) => {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(1.01 + i * 0.02, 0.0025, 8, 80),
          new THREE.MeshBasicMaterial({ color: ringColors[i], transparent: true, opacity: ringOpacity[i] })
        );
        ring.rotation.x = angle;
        rotGroup.add(ring);
      });

      // ── Compute node positions (Fibonacci sphere) ──
      const customers = data.customers;
      const invoices = data.invoices;
      const n = customers.length;
      const nodePos: THREE_T.Vector3[] = [];
      for (let i = 0; i < n; i++) {
        const phi = Math.acos(1 - 2 * (i + 0.5) / Math.max(n, 1));
        const theta = Math.PI * (1 + Math.sqrt(5)) * i;
        nodePos.push(new THREE.Vector3(
          0.76 * Math.sin(phi) * Math.cos(theta),
          0.76 * Math.sin(phi) * Math.sin(theta),
          0.76 * Math.cos(phi)
        ));
      }

      // ── Node sprite texture ──
      const spr = document.createElement("canvas");
      spr.width = 64; spr.height = 64;
      const sc = spr.getContext("2d")!;
      const sg = sc.createRadialGradient(32, 32, 0, 32, 32, 32);
      sg.addColorStop(0, "rgba(255,255,255,1)");
      sg.addColorStop(0.35, "rgba(255,255,255,0.85)");
      sg.addColorStop(1, "rgba(255,255,255,0)");
      sc.fillStyle = sg;
      sc.fillRect(0, 0, 64, 64);
      const sprTex = new THREE.CanvasTexture(spr);

      // ── Customer nodes as Points ──
      const arByCustomer = new Map<string, number>();
      invoices.forEach(inv => {
        const b = bal(inv);
        if (b > 0 && inv.customerId) arByCustomer.set(inv.customerId, (arByCustomer.get(inv.customerId) || 0) + b);
      });

      if (n > 0) {
        const nv = new Float32Array(n * 3);
        const nc = new Float32Array(n * 3);
        customers.forEach((c, i) => {
          nv[i * 3] = nodePos[i].x; nv[i * 3 + 1] = nodePos[i].y; nv[i * 3 + 2] = nodePos[i].z;
          const owed = arByCustomer.get(c.id) || 0;
          if (owed > 1000) { nc[i*3]=1.0; nc[i*3+1]=0.71; nc[i*3+2]=0.16; }  // gold
          else { nc[i*3]=0.24; nc[i*3+1]=0.77; nc[i*3+2]=0.94; }  // cyan
        });
        const nGeo = new THREE.BufferGeometry();
        nGeo.setAttribute("position", new THREE.BufferAttribute(nv, 3));
        nGeo.setAttribute("color", new THREE.BufferAttribute(nc, 3));
        rotGroup.add(new THREE.Points(nGeo, new THREE.PointsMaterial({
          size: 0.058, map: sprTex, vertexColors: true,
          transparent: true, alphaTest: 0.01, sizeAttenuation: true,
          blending: THREE.AdditiveBlending, depthWrite: false,
        })));

        // Gold ping rings on high-AR nodes
        customers.forEach((c, i) => {
          if ((arByCustomer.get(c.id) || 0) > 5000) {
            const pingMesh = new THREE.Mesh(
              new THREE.RingGeometry(0.042, 0.065, 16),
              new THREE.MeshBasicMaterial({ color: 0xf0b429, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
            );
            pingMesh.position.copy(nodePos[i]);
            pingMesh.lookAt(new THREE.Vector3(0, 0, 0));
            rotGroup.add(pingMesh);
          }
        });
      }

      // ── Filaments ──
      interface FilPair { a: number; b: number; gold: boolean }
      const filPairs: FilPair[] = [];
      const filV: number[] = [], filC: number[] = [];
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          if (nodePos[i].distanceTo(nodePos[j]) < 0.72 && Math.random() < 0.55) {
            const gold = (arByCustomer.get(customers[i]?.id) || 0) > 1000 || (arByCustomer.get(customers[j]?.id) || 0) > 1000;
            filPairs.push({ a: i, b: j, gold });
            filV.push(nodePos[i].x, nodePos[i].y, nodePos[i].z, nodePos[j].x, nodePos[j].y, nodePos[j].z);
            const r = gold ? 0.94 : 0.24, g = gold ? 0.71 : 0.77, b = gold ? 0.16 : 0.94;
            filC.push(r, g, b, r, g, b);
          }
        }
      }
      if (filV.length > 0) {
        const fGeo = new THREE.BufferGeometry();
        fGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(filV), 3));
        fGeo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(filC), 3));
        rotGroup.add(new THREE.LineSegments(fGeo, new THREE.LineBasicMaterial({
          vertexColors: true, transparent: true, opacity: 0.22,
          blending: THREE.AdditiveBlending, depthWrite: false,
        })));
      }

      // ── Interior particle cloud ──
      const PC = 700;
      const pv = new Float32Array(PC * 3);
      const pvBase = new Float32Array(PC * 3);
      const pvPhase = new Float32Array(PC);
      for (let i = 0; i < PC; i++) {
        const r = 0.7 * Math.cbrt(Math.random());
        const phi = Math.acos(2 * Math.random() - 1);
        const theta = 2 * Math.PI * Math.random();
        pvBase[i*3] = pv[i*3] = r * Math.sin(phi) * Math.cos(theta);
        pvBase[i*3+1] = pv[i*3+1] = r * Math.sin(phi) * Math.sin(theta);
        pvBase[i*3+2] = pv[i*3+2] = r * Math.cos(phi);
        pvPhase[i] = Math.random() * Math.PI * 2;
      }
      const pcGeo = new THREE.BufferGeometry();
      pcGeo.setAttribute("position", new THREE.BufferAttribute(pv, 3));
      const innerPts = new THREE.Points(pcGeo, new THREE.PointsMaterial({
        size: 0.011, color: 0x3ec5f0, transparent: true, opacity: 0.5,
        blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
      }));
      rotGroup.add(innerPts);

      // ── Pulse system ──
      const MAX_P = 18;
      const goldPPos = new Float32Array(MAX_P * 3);
      const cyanPPos = new Float32Array(MAX_P * 3);
      for (let i = 0; i < MAX_P; i++) { goldPPos[i*3+1] = 9999; cyanPPos[i*3+1] = 9999; }
      const gpGeo = new THREE.BufferGeometry();
      const cpGeo = new THREE.BufferGeometry();
      gpGeo.setAttribute("position", new THREE.BufferAttribute(goldPPos, 3));
      cpGeo.setAttribute("position", new THREE.BufferAttribute(cyanPPos, 3));
      const goldPMesh = new THREE.Points(gpGeo, new THREE.PointsMaterial({
        size: 0.044, color: 0xf0b429, transparent: true, opacity: 0.95,
        blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
      }));
      const cyanPMesh = new THREE.Points(cpGeo, new THREE.PointsMaterial({
        size: 0.038, color: 0x3ec5f0, transparent: true, opacity: 0.9,
        blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
      }));
      rotGroup.add(goldPMesh, cyanPMesh);

      interface Pulse { t: number; speed: number; filIdx: number; gold: boolean }
      const pulses: Pulse[] = filPairs.map((fp, i) => ({
        t: (i / Math.max(filPairs.length, 1)),
        speed: 0.0035 + Math.random() * 0.005,
        filIdx: i % Math.max(filPairs.length, 1),
        gold: fp.gold,
      }));

      // ── Animation loop ──
      let rotY = 0, tick = 0;

      const animate = () => {
        if (disposedRef.current) return;
        rafRef.current = requestAnimationFrame(animate);
        tick += 0.01;
        rotY += 0.0014;

        // Parallax
        mouseRef.current.tx += (mouseRef.current.x * 0.22 - mouseRef.current.tx) * 0.04;
        mouseRef.current.ty += (-mouseRef.current.y * 0.22 - mouseRef.current.ty) * 0.04;

        rotGroup.rotation.y = rotY + mouseRef.current.tx;
        rotGroup.rotation.x = mouseRef.current.ty;
        wireShell.rotation.y = -rotY * 0.28;
        wireShell.rotation.x = mouseRef.current.ty * 0.4;

        // Ripple spring
        const rs = rippleSpring.current;
        rs.scale += (rs.target - rs.scale) * 0.09;
        rotGroup.scale.setScalar(rs.scale);

        // Particle fluid animation
        const pcPos = pcGeo.attributes.position as THREE_T.BufferAttribute;
        const pa = pcPos.array as Float32Array;
        for (let i = 0; i < PC; i++) {
          const ph = pvPhase[i];
          pa[i*3]   = pvBase[i*3]   + Math.sin(tick * 0.65 + ph) * 0.013;
          pa[i*3+1] = pvBase[i*3+1] + Math.cos(tick * 0.48 + ph * 1.3) * 0.013;
          pa[i*3+2] = pvBase[i*3+2] + Math.sin(tick * 0.82 + ph * 0.7) * 0.010;
        }
        pcPos.needsUpdate = true;

        // Pulse animation
        if (filPairs.length > 0) {
          const gp = gpGeo.attributes.position as THREE_T.BufferAttribute;
          const cp = cpGeo.attributes.position as THREE_T.BufferAttribute;
          const ga = gp.array as Float32Array;
          const ca = cp.array as Float32Array;
          let gi = 0, ci = 0;
          pulses.forEach(p => {
            p.t += p.speed;
            if (p.t > 1) { p.t = 0; p.filIdx = (p.filIdx + 1) % filPairs.length; }
            const fp = filPairs[p.filIdx];
            if (!nodePos[fp.a] || !nodePos[fp.b]) return;
            const px = THREE.MathUtils.lerp(nodePos[fp.a].x, nodePos[fp.b].x, p.t);
            const py = THREE.MathUtils.lerp(nodePos[fp.a].y, nodePos[fp.b].y, p.t);
            const pz = THREE.MathUtils.lerp(nodePos[fp.a].z, nodePos[fp.b].z, p.t);
            if (p.gold && gi < MAX_P) { ga[gi*3]=px; ga[gi*3+1]=py; ga[gi*3+2]=pz; gi++; }
            if (!p.gold && ci < MAX_P) { ca[ci*3]=px; ca[ci*3+1]=py; ca[ci*3+2]=pz; ci++; }
          });
          for (let i = gi; i < MAX_P; i++) ga[i*3+1] = 9999;
          for (let i = ci; i < MAX_P; i++) ca[i*3+1] = 9999;
          gp.needsUpdate = true; cp.needsUpdate = true;
        }

        // Animate lights
        cyLight.position.x = Math.cos(tick * 0.28) * 2.5;
        cyLight.position.z = Math.sin(tick * 0.28) * 2.5;
        goldLight.position.x = Math.cos(tick * 0.18 + Math.PI) * 2;
        goldLight.position.y = Math.sin(tick * 0.14) * -1.5;

        renderer.render(scene, camera);
      };
      animate();

      // ── Resize ──
      const ro = new ResizeObserver(() => {
        if (!mount) return;
        const W2 = mount.clientWidth, H2 = mount.clientHeight;
        if (W2 > 0 && H2 > 0) {
          camera.aspect = W2 / H2;
          camera.updateProjectionMatrix();
          renderer.setSize(W2, H2);
        }
      });
      ro.observe(mount);

      // Store cleanup in ref
      (mount as HTMLDivElement & { _bobClean?: () => void })._bobClean = () => {
        ro.disconnect();
        if (mount.contains(renderer.domElement)) mount.removeChild(renderer.domElement);
        renderer.dispose();
      };
    })();

    return () => {
      disposedRef.current = true;
      cancelAnimationFrame(rafRef.current);
      const m = mount as HTMLDivElement & { _bobClean?: () => void };
      m._bobClean?.();
    };
  }, [data.customers.length]); // Rebuild when customer count changes

  const onMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    mouseRef.current.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    mouseRef.current.y = ((e.clientY - r.top) / r.height) * 2 - 1;
  }, []);

  return (
    <div
      ref={mountRef}
      onMouseMove={onMouseMove}
      onMouseLeave={() => { mouseRef.current.x = 0; mouseRef.current.y = 0; }}
      className={className}
      style={{ width: "100%", height: "100%", position: "relative" }}
    />
  );
}
