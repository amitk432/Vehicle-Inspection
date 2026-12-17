import { makeUserSpec } from "../factories/dataFactory";
import type { IsolatedStudioStack } from "../fixtures/studioFixture";
import type { GeneratedImage } from "../factories/imageFactory";

export interface ProvisionedActors {
  admin: { id: string; username: string; password: string };
  operator: { id: string; username: string; password: string };
  inspector: { id: string; username: string; password: string };
  viewer: { id: string; username: string; password: string };
}

export async function bootstrapActorsViaApi(stack: IsolatedStudioStack, suffix = "01"): Promise<ProvisionedActors> {
  const adminSpec = makeUserSpec("admin", suffix);
  const opSpec = makeUserSpec("operator", suffix);
  const inspSpec = makeUserSpec("inspector", suffix);
  const viewSpec = makeUserSpec("viewer", suffix);

  const client = await stack.newApiClient();
  try {
    const adminSession = await client.auth.setupAdmin(adminSpec.username, adminSpec.display_name, adminSpec.password);
    const opUser = await client.auth.createUser(opSpec);
    const inspUser = await client.auth.createUser(inspSpec);
    const viewUser = await client.auth.createUser(viewSpec);

    return {
      admin: { id: adminSession.user.id, username: adminSpec.username, password: adminSpec.password },
      operator: { id: opUser.id, username: opSpec.username, password: opSpec.password },
      inspector: { id: inspUser.id, username: inspSpec.username, password: inspSpec.password },
      viewer: { id: viewUser.id, username: viewSpec.username, password: viewSpec.password },
    };
  } finally {
    await client.raw.dispose();
  }
}

export async function createAssignedCarViaApi(params: {
  stack: IsolatedStudioStack;
  actor: { username: string; password: string };
  images: GeneratedImage[];
  batchLabel?: string;
  assignReason?: string;
  identity?: { make: string; model: string; body_type?: string; plate_text?: string; reason: string };
  markAnalysedWithoutWorker?: boolean;
}): Promise<{ carId: string; imageIds: string[] }> {
  const client = await params.stack.newApiClient();
  try {
    await client.auth.login(params.actor.username, params.actor.password);
    const up = await client.intake.uploadBatch(params.images, params.batchLabel ?? "Test Setup");
    const imageIds = up.results.map((r) => r.image_id!);

    if (params.markAnalysedWithoutWorker ?? true) {
      params.stack.sqlite().markImagesAnalysedForFlow(
        imageIds,
        params.images[0]?.width ?? 960,
        params.images[0]?.height ?? 640,
      );
    } else {
      await params.stack.waitForAllJobsDone(60_000);
    }

    const assignRes = await client.intake.assignBulk(imageIds, null, params.assignReason ?? "Test vehicle assignment");
    if (assignRes.status() !== 200) {
      throw new Error(`assignBulk failed (${assignRes.status()}): ${await assignRes.text()}`);
    }
    const { car_id: carId } = (await assignRes.json()) as { car_id: string };

    if (params.identity) {
      const detail = await client.cars.detail(carId);
      await client.cars.patchCar(carId, { version: detail.version, ...params.identity });
    }
    return { carId, imageIds };
  } finally {
    await client.raw.dispose();
  }
}
