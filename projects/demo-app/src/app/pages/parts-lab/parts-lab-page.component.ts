import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  GridHelper,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three';
import { EngineModule, EngineService } from 'triangular-engine';
import {
  buildPartMesh,
  derivePartColliders,
  derivePartMassProperties,
  derivePartSockets,
  generatePartSkeleton,
  PART_AIRCRAFT_WING_ARCHETYPE,
  PART_ROCKET_ENGINE_ARCHETYPE,
  PART_ROCKET_FUEL_TANK_ARCHETYPE,
  PART_ROCKET_LANDING_LEG_ARCHETYPE,
  posePartVariant,
  type IPartArchetype,
  type IPartMassProperties,
  type IPartSolid,
  type IPartVariant,
  type PartSocketKind,
} from 'triangular-engine/procedural';

interface IPartDisplayItem {
  readonly archetype: IPartArchetype;
  readonly baseOffsetM: readonly [number, number, number];
  baseVariant: IPartVariant;
  posedVariant: IPartVariant;
  meshGroup: Group;
  socketGroup: Group;
}

const SOCKET_GIZMO_COLOR_BY_KIND: Record<PartSocketKind, string> = {
  attach: '#4caf50', // green
  thrust: '#ff9800', // orange
  foot: '#2196f3', // blue
  pivot: '#e91e63', // pink
  lift: '#9c27b0', // purple
};

const DEG_TO_RAD = Math.PI / 180;

@Component({
  selector: 'app-parts-lab-page',
  imports: [RouterLink, EngineModule],
  templateUrl: './parts-lab-page.component.html',
  styleUrl: './parts-lab-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [EngineService.provide({ showFPS: true })],
  host: { class: 'flex-page' },
})
export class PartsLabPageComponent {
  private readonly engine = inject(EngineService);
  private readonly destroyRef = inject(DestroyRef);

  readonly seed = signal(42);
  readonly wireframe = signal(false);
  readonly showSockets = signal(true);

  readonly selectedPartIndex = signal(0); // 0 = wing, 1 = leg, 2 = engine, 3 = tank
  readonly wingFlapDeg = signal(0.0); // -25 to +25 deg
  readonly legDeploy01 = signal(0.0); // 0 to 1 (0 to 66 deg + 0.65m stroke)
  readonly engineGimbalDeg = signal(0.0); // -10 to +10 deg

  readonly currentMassProps = signal<IPartMassProperties | null>(null);

  private readonly rootGroup = new Group();
  private displayItems: IPartDisplayItem[] = [];

  constructor() {
    const grid = new GridHelper(24, 24, 0x445566, 0x223344);
    grid.position.y = 0.001;
    this.rootGroup.add(grid);

    this.engine.scene.add(this.rootGroup);

    this.rebuildAllParts();

    this.destroyRef.onDestroy(() => this.dispose());
  }

  setSeed(value: number): void {
    this.seed.set(Math.max(0, Math.floor(value)));
    this.rebuildAllParts();
  }

  randomizeSeed(): void {
    this.setSeed(Math.floor(Math.random() * 100_000));
  }

  toggleWireframe(): void {
    this.wireframe.update((v) => !v);
    this.updateMaterials();
  }

  toggleSockets(): void {
    this.showSockets.update((v) => !v);
    for (const item of this.displayItems) {
      item.socketGroup.visible = this.showSockets();
    }
  }

  onWingFlapSlider(event: Event): void {
    const target = event.target as HTMLInputElement;
    const value = parseFloat(target.value);
    this.wingFlapDeg.set(value);
    this.updatePartPose(0, value * DEG_TO_RAD);
  }

  onLegDeploySlider(event: Event): void {
    const target = event.target as HTMLInputElement;
    const value = parseFloat(target.value);
    this.legDeploy01.set(value);
    const maxRad = this.displayItems[1]?.archetype.joint?.rangeRad[1] ?? 1.15;
    this.updatePartPose(1, value * maxRad);
  }

  onEngineGimbalSlider(event: Event): void {
    const target = event.target as HTMLInputElement;
    const value = parseFloat(target.value);
    this.engineGimbalDeg.set(value);
    this.updatePartPose(2, value * DEG_TO_RAD);
  }

  selectPart(index: number): void {
    this.selectedPartIndex.set(index);
    if (this.displayItems[index]) {
      this.currentMassProps.set(this.displayItems[index].posedVariant.mass);
    }
  }

  private rebuildAllParts(): void {
    for (const item of this.displayItems) {
      item.meshGroup.clear();
      item.socketGroup.clear();
    }
    this.displayItems = [];

    const archetypes: {
      archetype: IPartArchetype;
      offset: readonly [number, number, number];
    }[] = [
      { archetype: PART_AIRCRAFT_WING_ARCHETYPE, offset: [-4.5, 0.8, 0] },
      { archetype: PART_ROCKET_LANDING_LEG_ARCHETYPE, offset: [-1.5, 1.8, 0] },
      { archetype: PART_ROCKET_ENGINE_ARCHETYPE, offset: [1.5, 1.2, 0] },
      { archetype: PART_ROCKET_FUEL_TANK_ARCHETYPE, offset: [4.5, 1.5, 0] },
    ];

    for (let i = 0; i < archetypes.length; i++) {
      const { archetype, offset } = archetypes[i];
      const skeleton = generatePartSkeleton(archetype, this.seed() + i * 37);
      const sockets = derivePartSockets(skeleton, archetype, this.seed() + i * 37);
      const colliders = derivePartColliders(skeleton, archetype);
      const mass = derivePartMassProperties(skeleton);

      const baseVariant: IPartVariant = {
        solids: skeleton,
        sockets,
        colliders,
        mass,
        joint: archetype.joint,
      };

      const meshGroup = new Group();
      const socketGroup = new Group();

      const itemGroup = new Group();
      itemGroup.position.set(offset[0], offset[1], offset[2]);
      itemGroup.add(meshGroup, socketGroup);
      this.rootGroup.add(itemGroup);

      const item: IPartDisplayItem = {
        archetype,
        baseOffsetM: offset,
        baseVariant,
        posedVariant: baseVariant,
        meshGroup,
        socketGroup,
      };

      this.displayItems.push(item);
    }

    // 1. Initial render for all 4 items
    for (const item of this.displayItems) {
      this.renderItemVisuals(item);
    }

    // 2. Apply active joint poses
    this.updatePartPose(0, this.wingFlapDeg() * DEG_TO_RAD);
    const maxLegRad = this.displayItems[1]?.archetype.joint?.rangeRad[1] ?? 1.15;
    this.updatePartPose(1, this.legDeploy01() * maxLegRad);
    this.updatePartPose(2, this.engineGimbalDeg() * DEG_TO_RAD);

    this.selectPart(this.selectedPartIndex());
  }

  private updatePartPose(index: number, angleRad: number): void {
    const item = this.displayItems[index];
    if (!item) return;

    item.posedVariant = posePartVariant(item.baseVariant, angleRad);
    this.renderItemVisuals(item);

    if (this.selectedPartIndex() === index) {
      this.currentMassProps.set(item.posedVariant.mass);
    }
  }

  private renderItemVisuals(item: IPartDisplayItem): void {
    // 1. Mesh
    item.meshGroup.clear();
    const meshResult = buildPartMesh(item.posedVariant.solids, item.archetype);
    const mat = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.45,
      metalness: 0.35,
      wireframe: this.wireframe(),
      side: DoubleSide,
    });
    const mesh = new Mesh(meshResult.geometry, mat);
    item.meshGroup.add(mesh);

    // 2. Sockets
    item.socketGroup.clear();
    item.socketGroup.visible = this.showSockets();
    for (const socket of item.posedVariant.sockets) {
      const colorHex = SOCKET_GIZMO_COLOR_BY_KIND[socket.kind] ?? '#ffffff';
      const sphereMat = new MeshBasicMaterial({ color: colorHex });
      const sphereGeom = new SphereGeometry(0.035, 12, 8);
      const socketMesh = new Mesh(sphereGeom, sphereMat);
      socketMesh.position.set(...socket.positionM);
      item.socketGroup.add(socketMesh);

      // Orientation pointer line
      const pointerGeom = new BufferGeometry();
      const start = new Vector3(...socket.positionM);
      const dirVec = new Vector3(0, 0, 0.22).applyQuaternion(
        new Quaternion(...socket.orientation),
      );
      const end = start.clone().add(dirVec);

      pointerGeom.setAttribute(
        'position',
        new Float32BufferAttribute(
          [start.x, start.y, start.z, end.x, end.y, end.z],
          3,
        ),
      );
      const lineMat = new LineBasicMaterial({ color: colorHex, linewidth: 2 });
      const line = new LineSegments(pointerGeom, lineMat);
      item.socketGroup.add(line);
    }
  }

  private updateMaterials(): void {
    for (const item of this.displayItems) {
      item.meshGroup.traverse((child) => {
        if (child instanceof Mesh && child.material instanceof MeshStandardMaterial) {
          child.material.wireframe = this.wireframe();
        }
      });
    }
  }

  private dispose(): void {
    this.rootGroup.clear();
  }
}
