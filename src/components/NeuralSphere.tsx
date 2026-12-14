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

  useEffect(() => {
    rippleSpring.current.target = 1.07;
    const t = setTimeout(() => { rippleSpring.current.target = 1.0; }, 500);
    return () => clearTimeout(t);
  }, [ripple]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || typeof window === "undefined") return;
    disposedRef.current = false;

    (async () => {
      const THREE = await import("three");
      if (disposedRef.current || !mount) return;

      const W = mount.clientWidth || 380;
      const H = mount.clientHeight || 380;

      // ── Renderer ──
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(W, H);
      renderer.setClearColor(0x000000, 0);
      mount.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(40, W / H, 0.1, 100);
      camera.position.z = 3.8;

      // ── Lights ──
      scene.add(new THREE.AmbientLight(0x050d1f, 2.2));
      const cyLight = new THREE.PointLight(0x3ec5f0, 5.5, 18);
      cyLight.position.set(2.5, 2.5, 2);
      scene.add(cyLight);
      const goldLight = new THREE.PointLight(0xf0b429, 4.0, 16);
      goldLight.position.set(-2.5, -1.5, 1.5);
      scene.add(goldLight);
      const rimLight = new THREE.PointLight(0x3ec5f0, 2.2, 10);
      rimLight.position.set(0, -3, -2);
      scene.add(rimLight);
      const backLight = new THREE.PointLight(0xf0b429, 1.5, 12);
      backLight.position.set(0, 3, -3);
      scene.add(backLight);

      // ── Main rotation group ──
      const rotGroup = new THREE.Group();
      scene.add(rotGroup);

      // ── LIQUID CORE: Icosahedron with animated vertices ──
      const liquidGeo = new THREE.IcosahedronGeometry(0.82, 6);
      const liquidPosAttr = liquidGeo.attributes.position as THREE_T.BufferAttribute;
      const liquidBase = (liquidPosAttr.array as Float32Array).slice();
      const liquidCount = liquidPosAttr.count;
      const liquidPhase = new Float32Array(liquidCount);
      for (let i = 0; i < liquidCount; i++) {
        liquidPhase[i] = Math.random() * Math.PI * 2;
      }
      const liquidMat = new THREE.MeshPhysicalMaterial({
        color: 0x0a1830,
        emissive: 0x0a1830,
        emissiveIntensity: 0.08,
        metalness: 0.85,
        roughness: 0.08,
        transparent: true,
        opacity: 0.9,
        envMapIntensity: 1.2,
        side: THREE.FrontSide,
      });
      const liquidMesh = new THREE.Mesh(liquidGeo, liquidMat);
      rotGroup.add(liquidMesh);

      // ── Inner dark fill (depth) ──
      rotGroup.add(new THREE.Mesh(
        new THREE.SphereGeometry(0.78, 32, 32),
        new THREE.MeshBasicMaterial({ color: 0x010408, transparent: true, opacity: 0.95, side: THREE.BackSide })
      ));

      // ── Outer glass skin ──
      rotGroup.add(new THREE.Mesh(
        new THREE.SphereGeometry(1.0, 72, 72),
        new THREE.MeshPhysicalMaterial({
          color: 0x0d1f3c, transparent: true, opacity: 0.08,
          metalness: 0.6, roughness: 0.04, side: THREE.FrontSide,
        })
      ));

      // ── Holographic wireframe shells (counter-rotate) ──
      const wireShell = new THREE.Mesh(
        new THREE.IcosahedronGeometry(1.06, 3),
        new THREE.MeshBasicMaterial({ color: 0x3ec5f0, wireframe: true, transparent: true, opacity: 0.045 })
      );
      scene.add(wireShell);
      const wireOuter = new THREE.Mesh(
        new THREE.OctahedronGeometry(1.14, 3),
        new THREE.MeshBasicMaterial({ color: 0xf0b429, wireframe: true, transparent: true, opacity: 0.025 })
      );
      scene.add(wireOuter);

      // ── Equatorial rings (6 rings at various angles) ──
      const ringDefs = [
        { r: 1.01, t: 0.0025, a: Math.PI / 2,   c: 0xf0b429, o: 0.70 },
        { r: 1.02, t: 0.0018, a: Math.PI / 3,   c: 0x3ec5f0, o: 0.35 },
        { r: 1.03, t: 0.0015, a: Math.PI / 7,   c: 0x3ec5f0, o: 0.20 },
        { r: 1.04, t: 0.0012, a: -Math.PI / 5,  c: 0xf0b429, o: 0.15 },
        { r: 1.05, t: 0.001,  a: Math.PI / 4,   c: 0x3ec5f0, o: 0.10 },
        { r: 1.01, t: 0.003,  a: Math.PI / 6,   c: 0x6de0ff, o: 0.22 },
      ];
      const ringMeshes: THREE_T.Mesh[] = [];
      ringDefs.forEach((rd) => {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(rd.r, rd.t, 8, 100),
          new THREE.MeshBasicMaterial({ color: rd.c, transparent: true, opacity: rd.o })
        );
        ring.rotation.x = rd.a;
        rotGroup.add(ring);
        ringMeshes.push(ring);
      });

      // ── Energy arc rings (orbit independently) ──
      const arcGroup = new THREE.Group();
      scene.add(arcGroup);
      [
        { r: 1.09, color: 0x3ec5f0, opac: 0.4, arcLen: 0.28 },
        { r: 1.11, color: 0xf0b429, opac: 0.3, arcLen: 0.18 },
      ].forEach((ad) => {
        const pts: THREE_T.Vector3[] = [];
        const seg = 64;
        for (let i = 0; i <= seg; i++) {
          const angle = (i / seg) * Math.PI * 2 * ad.arcLen;
          pts.push(new THREE.Vector3(Math.cos(angle) * ad.r, 0, Math.sin(angle) * ad.r));
        }
        arcGroup.add(new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({
            color: ad.color, transparent: true, opacity: ad.opac,
            blending: THREE.AdditiveBlending, depthWrite: false,
          })
        ));
      });

      // ── Fibonacci sphere nodes from customer data ──
      const customers = data.customers;
      const invoices = data.invoices;
      const n = customers.length;
      const nodePos: THREE_T.Vector3[] = [];
      for (let i = 0; i < n; i++) {
        const phi = Math.acos(1 - 2 * (i + 0.5) / Math.max(n, 1));
        const theta = Math.PI * (1 + Math.sqrt(5)) * i;
        nodePos.push(new THREE.Vector3(
          0.72 * Math.sin(phi) * Math.cos(theta),
          0.72 * Math.sin(phi) * Math.sin(theta),
          0.72 * Math.cos(phi)
        ));
      }

      // ── Node sprite texture ──
      const spr = document.createElement("canvas");
      spr.width = 96; spr.height = 96;
      const sc = spr.getContext("2d")!;
      const sg = sc.createRadialGradient(48, 48, 0, 48, 48, 48);
      sg.addColorStop(0, "rgba(255,255,255,1)");
      sg.addColorStop(0.3, "rgba(255,255,255,0.9)");
      sg.addColorStop(0.7, "rgba(255,255,255,0.3)");
      sg.addColorStop(1, "rgba(255,255,255,0)");
      sc.fillStyle = sg;
      sc.fillRect(0, 0, 96, 96);
      const sprTex = new THREE.CanvasTexture(spr);

      // ── Colored customer nodes ──
      const arByCustomer = new Map<string, number>();
      invoices.forEach((inv) => {
        const b = bal(inv);
        if (b > 0 && inv.customerId) arByCustomer.set(inv.customerId, (arByCustomer.get(inv.customerId) || 0) + b);
      });

      if (n > 0) {
        const nv = new Float32Array(n * 3);
        const nc = new Float32Array(n * 3);
        customers.forEach((c, i) => {
          nv[i * 3] = nodePos[i].x; nv[i * 3 + 1] = nodePos[i].y; nv[i * 3 + 2] = nodePos[i].z;
          const owed = arByCustomer.get(c.id) || 0;
          if (owed > 1000) { nc[i*3]=1.0; nc[i*3+1]=0.71; nc[i*3+2]=0.16; }
          else { nc[i*3]=0.24; nc[i*3+1]=0.77; nc[i*3+2]=0.94; }
        });
        const nGeo = new THREE.BufferGeometry();
        nGeo.setAttribute("position", new THREE.BufferAttribute(nv, 3));
        nGeo.setAttribute("color", new THREE.BufferAttribute(nc, 3));
        rotGroup.add(new THREE.Points(nGeo, new THREE.PointsMaterial({
          size: 0.072, map: sprTex, vertexColors: true,
          transparent: true, alphaTest: 0.01, sizeAttenuation: true,
          blending: THREE.AdditiveBlending, depthWrite: false,
        })));

        // Gold rings on high-AR nodes
        customers.forEach((c, i) => {
          if ((arByCustomer.get(c.id) || 0) > 5000) {
            const pingMesh = new THREE.Mesh(
              new THREE.RingGeometry(0.048, 0.075, 20),
              new THREE.MeshBasicMaterial({ color: 0xf0b429, transparent: true, opacity: 0.65, side: THREE.DoubleSide })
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
          if (nodePos[i].distanceTo(nodePos[j]) < 0.68 && Math.random() < 0.5) {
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
          vertexColors: true, transparent: true, opacity: 0.28,
          blending: THREE.AdditiveBlending, depthWrite: false,
        })));
      }

      // ── Interior particle cloud ──
      const PC = 1200;
      const pv = new Float32Array(PC * 3);
      const pvBase = new Float32Array(PC * 3);
      const pvPhase = new Float32Array(PC);
      const pvSpeed = new Float32Array(PC);
      for (let i = 0; i < PC; i++) {
        const r = 0.68 * Math.cbrt(Math.random());
        const phi = Math.acos(2 * Math.random() - 1);
        const theta = 2 * Math.PI * Math.random();
        pvBase[i*3]   = pv[i*3]   = r * Math.sin(phi) * Math.cos(theta);
        pvBase[i*3+1] = pv[i*3+1] = r * Math.sin(phi) * Math.sin(theta);
        pvBase[i*3+2] = pv[i*3+2] = r * Math.cos(phi);
        pvPhase[i] = Math.random() * Math.PI * 2;
        pvSpeed[i] = 0.5 + Math.random() * 0.8;
      }
      const pcGeo = new THREE.BufferGeometry();
      pcGeo.setAttribute("position", new THREE.BufferAttribute(pv, 3));
      rotGroup.add(new THREE.Points(pcGeo, new THREE.PointsMaterial({
        size: 0.009, color: 0x3ec5f0, transparent: true, opacity: 0.55,
        blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
      })));

      // ── Gold interior particles ──
      const GPC = 400;
      const gpv = new Float32Array(GPC * 3);
      const gpvBase = new Float32Array(GPC * 3);
      const gpvPhase = new Float32Array(GPC);
      for (let i = 0; i < GPC; i++) {
        const r = 0.4 * Math.cbrt(Math.random());
        const phi = Math.acos(2 * Math.random() - 1);
        const theta = 2 * Math.PI * Math.random();
        gpvBase[i*3]   = gpv[i*3]   = r * Math.sin(phi) * Math.cos(theta);
        gpvBase[i*3+1] = gpv[i*3+1] = r * Math.sin(phi) * Math.sin(theta);
        gpvBase[i*3+2] = gpv[i*3+2] = r * Math.cos(phi);
        gpvPhase[i] = Math.random() * Math.PI * 2;
      }
      const gpcGeo = new THREE.BufferGeometry();
      gpcGeo.setAttribute("position", new THREE.BufferAttribute(gpv, 3));
      rotGroup.add(new THREE.Points(gpcGeo, new THREE.PointsMaterial({
        size: 0.014, color: 0xf0b429, transparent: true, opacity: 0.35,
        blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
      })));

      // ── Pulse travelers ──
      const MAX_P = 24;
      const goldPPos = new Float32Array(MAX_P * 3);
      const cyanPPos = new Float32Array(MAX_P * 3);
      for (let i = 0; i < MAX_P; i++) { goldPPos[i*3+1] = 9999; cyanPPos[i*3+1] = 9999; }
      const gpGeo = new THREE.BufferGeometry();
      const cpGeo = new THREE.BufferGeometry();
      gpGeo.setAttribute("position", new THREE.BufferAttribute(goldPPos, 3));
      cpGeo.setAttribute("position", new THREE.BufferAttribute(cyanPPos, 3));
      rotGroup.add(new THREE.Points(gpGeo, new THREE.PointsMaterial({
        size: 0.055, color: 0xf0b429, transparent: true, opacity: 1.0,
        blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
      })));
      rotGroup.add(new THREE.Points(cpGeo, new THREE.PointsMaterial({
        size: 0.045, color: 0x3ec5f0, transparent: true, opacity: 0.95,
        blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
      })));

      interface Pulse { t: number; speed: number; filIdx: number; gold: boolean }
      const pulses: Pulse[] = filPairs.length > 0 ? filPairs.map((fp, i) => ({
        t: (i / Math.max(filPairs.length, 1)),
        speed: 0.003 + Math.random() * 0.006,
        filIdx: i % Math.max(filPairs.length, 1),
        gold: fp.gold,
      })) : [];

      // ── Animation loop ──
      let rotY = 0, tick = 0;

      const animate = () => {
        if (disposedRef.current) return;
        rafRef.current = requestAnimationFrame(animate);
        tick += 0.008;
        rotY += 0.0012;

        mouseRef.current.tx += (mouseRef.current.x * 0.25 - mouseRef.current.tx) * 0.04;
        mouseRef.current.ty += (-mouseRef.current.y * 0.25 - mouseRef.current.ty) * 0.04;

        rotGroup.rotation.y = rotY + mouseRef.current.tx;
        rotGroup.rotation.x = mouseRef.current.ty;

        wireShell.rotation.y = -rotY * 0.22 + mouseRef.current.tx * 0.3;
        wireShell.rotation.x = mouseRef.current.ty * 0.35;
        wireOuter.rotation.y = rotY * 0.14;
        wireOuter.rotation.x = rotY * 0.07;

        arcGroup.rotation.y = tick * 0.4;
        arcGroup.rotation.x = Math.sin(tick * 0.3) * 0.35;

        ringMeshes.forEach((ring, i) => {
          ring.rotation.z = tick * (0.04 + i * 0.012);
        });

        const rs = rippleSpring.current;
        rs.scale += (rs.target - rs.scale) * 0.08;
        rotGroup.scale.setScalar(rs.scale);

        // ── LIQUID MORPHING (core effect) ──
        const lpa = liquidPosAttr.array as Float32Array;
        for (let i = 0; i < liquidCount; i++) {
          const ox = liquidBase[i * 3];
          const oy = liquidBase[i * 3 + 1];
          const oz = liquidBase[i * 3 + 2];
          const ph = liquidPhase[i];
          const noise =
            0.048 * Math.sin(ox * 2.3 + tick * 0.65 + ph) * Math.cos(oy * 1.9 + tick * 0.44) +
            0.032 * Math.sin(oz * 2.8 + tick * 0.88 + ph * 1.2) * Math.cos(ox * 2.5 + tick * 0.35) +
            0.022 * Math.sin(oy * 3.4 + tick * 1.15 + ph * 0.7) * Math.cos(oz * 3.1 + tick * 0.55);
          const s = 1 + noise;
          lpa[i * 3]     = ox * s;
          lpa[i * 3 + 1] = oy * s;
          lpa[i * 3 + 2] = oz * s;
        }
        liquidPosAttr.needsUpdate = true;
        liquidGeo.computeVertexNormals();

        // ── Particle fluid ──
        const pcPos = pcGeo.attributes.position as THREE_T.BufferAttribute;
        const pa = pcPos.array as Float32Array;
        for (let i = 0; i < PC; i++) {
          const ph = pvPhase[i], sp = pvSpeed[i];
          pa[i*3]   = pvBase[i*3]   + Math.sin(tick * 0.6 * sp + ph) * 0.016;
          pa[i*3+1] = pvBase[i*3+1] + Math.cos(tick * 0.45 * sp + ph * 1.3) * 0.016;
          pa[i*3+2] = pvBase[i*3+2] + Math.sin(tick * 0.78 * sp + ph * 0.6) * 0.012;
        }
        pcPos.needsUpdate = true;

        const gpcPos = gpcGeo.attributes.position as THREE_T.BufferAttribute;
        const ga2 = gpcPos.array as Float32Array;
        for (let i = 0; i < GPC; i++) {
          const ph = gpvPhase[i];
          ga2[i*3]   = gpvBase[i*3]   + Math.sin(tick * 0.4 + ph) * 0.012;
          ga2[i*3+1] = gpvBase[i*3+1] + Math.cos(tick * 0.55 + ph * 1.1) * 0.012;
          ga2[i*3+2] = gpvBase[i*3+2] + Math.sin(tick * 0.7 + ph * 0.9) * 0.009;
        }
        gpcPos.needsUpdate = true;

        if (filPairs.length > 0 && pulses.length > 0) {
          const gp = gpGeo.attributes.position as THREE_T.BufferAttribute;
          const cp = cpGeo.attributes.position as THREE_T.BufferAttribute;
          const ga = gp.array as Float32Array;
          const ca = cp.array as Float32Array;
          let gi = 0, ci = 0;
          pulses.forEach((p) => {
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

        // Orbital light animation
        cyLight.position.x = Math.cos(tick * 0.26) * 3.0;
        cyLight.position.z = Math.sin(tick * 0.26) * 3.0;
        cyLight.position.y = Math.sin(tick * 0.18) * 2.0;
        goldLight.position.x = Math.cos(tick * 0.16 + Math.PI) * 2.8;
        goldLight.position.y = Math.sin(tick * 0.12) * -2.0;
        goldLight.position.z = Math.cos(tick * 0.22) * 2.2;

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
  }, [data.customers.length]);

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
