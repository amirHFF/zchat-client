import React, { useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";

interface AudioOrbProps {
  /** تابعی که سطح صدا (0..1) را برمی‌گرداند */
  getLevel: () => number;
  /** رنگ بالا/پایین کره */
  colorA?: string;
  colorB?: string;
  particles?: number;
  size?: number | string;
}

const particleVertex = /* glsl */ `
  uniform float uTime;
  uniform float uLevel;
  uniform float uSize;
  attribute float aSeed;
  varying float vMix;
  varying float vAlpha;

  void main() {
    vec3 n = normalize(position);

    // موج نرم روی سطح؛ با بلندتر شدن صدا دامنه‌اش زیاد می‌شود
    float w = sin(n.x * 3.0 + uTime * 1.2)
            + sin(n.y * 4.0 - uTime * 1.5)
            + sin(n.z * 5.0 + uTime * 0.9);
    w /= 3.0;

    float disp = w * (0.05 + uLevel * 0.30) + uLevel * 0.10;
    // هر ذره کمی متفاوت واکنش نشان می‌دهد
    disp += (aSeed - 0.5) * uLevel * 0.12;

    vec4 mv = modelViewMatrix * vec4(n * (1.0 + disp), 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uSize * (0.55 + aSeed * 0.9 + uLevel * 0.8) / -mv.z;

    vMix = clamp(n.y * 0.5 + 0.5 + w * 0.25, 0.0, 1.0);
    vAlpha = 0.35 + 0.65 * (n.z * 0.5 + 0.5); // ذره‌های جلو روشن‌تر
  }
`;

const particleFragment = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uLevel;
  varying float vMix;
  varying float vAlpha;

  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.05, d);
    vec3 c = mix(uColorA, uColorB, vMix) * (1.0 + uLevel * 0.8);
    gl_FragColor = vec4(c, a * vAlpha);
  }
`;

const glowVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const glowFragment = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uLevel;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float g = pow(max(0.0, 1.0 - d), 2.2);
    vec3 c = mix(uColorB, uColorA, vUv.y);
    gl_FragColor = vec4(c, g * (0.28 + uLevel * 0.5));
  }
`;

function fibonacciSphere(count: number) {
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const t = golden * i;
    positions.set([Math.cos(t) * r, y, Math.sin(t) * r], i * 3);
    seeds[i] = Math.random();
  }
  return { positions, seeds };
}

function Scene({
  getLevel,
  colorA,
  colorB,
  particles,
}: Required<Omit<AudioOrbProps, "size">>) {
  const group = useRef<THREE.Group>(null);
  const smooth = useRef(0);

  const { positions, seeds } = useMemo(() => fibonacciSphere(particles), [particles]);

  const pointUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uLevel: { value: 0 },
      uSize: { value: 14 * Math.min(window.devicePixelRatio, 2) },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
    }),
    [colorA, colorB],
  );

  const glowUniforms = useMemo(
    () => ({
      uLevel: { value: 0 },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
    }),
    [colorA, colorB],
  );

  useFrame((_, delta) => {
    // حمله سریع، افت آهسته → حرکت طبیعی و بدون لرزش
    const target = getLevel();
    const k = target > smooth.current ? 0.35 : 0.08;
    smooth.current += (target - smooth.current) * k;
    const level = smooth.current;

    pointUniforms.uTime.value += delta;
    pointUniforms.uLevel.value = level;
    glowUniforms.uLevel.value = level;

    if (group.current) {
      group.current.rotation.y += delta * (0.12 + level * 0.8);
      group.current.rotation.x = Math.sin(pointUniforms.uTime.value * 0.3) * 0.15;
      const s = 1 + level * 0.12;
      group.current.scale.setScalar(s);
    }
  });

  return (
    <>
      {/* هاله‌ی پشت کره */}
      <mesh position={[0, 0, -0.5]} scale={4.2}>
        <planeGeometry args={[1, 1]} />
        <shaderMaterial
          vertexShader={glowVertex}
          fragmentShader={glowFragment}
          uniforms={glowUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      <group ref={group}>
        <points frustumCulled={false}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[positions, 3]} />
            <bufferAttribute attach="attributes-aSeed" args={[seeds, 1]} />
          </bufferGeometry>
          <shaderMaterial
            vertexShader={particleVertex}
            fragmentShader={particleFragment}
            uniforms={pointUniforms}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </points>
      </group>
    </>
  );
}

export default function AudioOrb({
  getLevel,
  colorA = "#4cc9ff",
  colorB = "#c04dff",
  particles = 4500,
  size = 360,
}: AudioOrbProps) {
  return (
    <div style={{ width: size, height: size }}>
      <Canvas
        camera={{ position: [0, 0, 3.2], fov: 45 }}
        dpr={[1, 2]}
        gl={{ alpha: true, antialias: true }}
      >
        <Scene
          getLevel={getLevel}
          colorA={colorA}
          colorB={colorB}
          particles={particles}
        />
      </Canvas>
    </div>
  );
}
