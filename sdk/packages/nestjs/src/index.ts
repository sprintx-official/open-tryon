import { TryOnError, toHttpError, type TryOnHandler, type TryOnResponse, type PublicProduct } from "@open-tryon/core";
import { Body, Controller, Get, HttpCode, HttpException, Inject, Injectable, Module, Post, type DynamicModule } from "@nestjs/common";

/** Injection token for the handler. */
export const TRYON_HANDLER = Symbol("TRYON_HANDLER");

/** Body size to give your JSON parser, for example `app.useBodyParser("json", { limit: TRYON_BODY_LIMIT })`. Nest's default (100 kb) is too small for a photo. */
export const TRYON_BODY_LIMIT = "12mb";

/** Wraps the handler so other providers in your app can run a try-on too. */
@Injectable()
export class TryOnService {
  constructor(@Inject(TRYON_HANDLER) private readonly handler: TryOnHandler) {}

  /**
   * Products for the picker.
   * @returns The public product list.
   */
  listProducts(): PublicProduct[] {
    return this.handler.listProducts();
  }

  /**
   * Runs a try-on.
   * @param input - `{ productId, photo }` from the page.
   * @returns The result image as a data URL.
   * @throws HttpException with the SDK's error body and status.
   */
  async tryOn(input: { productId?: unknown; productIds?: unknown; photo?: unknown }): Promise<TryOnResponse> {
    try {
      return await this.handler.tryOn({ productId: input?.productId, productIds: input?.productIds, photo: input?.photo });
    } catch (error) {
      const { status, body } = toHttpError(error);
      throw new HttpException(body, status);
    }
  }
}

/** `GET /tryon` lists products, `POST /tryon` runs a try-on. Move it with Nest's RouterModule if you need another path. */
@Controller("tryon")
export class TryOnController {
  constructor(@Inject(TryOnService) private readonly service: TryOnService) {}

  @Get()
  products(): { products: PublicProduct[] } {
    return { products: this.service.listProducts() };
  }

  @Post()
  @HttpCode(200)
  tryOn(@Body() body: { productId?: unknown; productIds?: unknown; photo?: unknown }): Promise<TryOnResponse> {
    if (typeof body !== "object" || body === null) {
      const { status, body: errorBody } = toHttpError(new TryOnError("INVALID_INPUT", "The request was not valid JSON."));
      throw new HttpException(errorBody, status);
    }
    return this.service.tryOn(body);
  }
}

/** Nest module. Import it with `TryOnModule.register({ handler })`. */
@Module({})
export class TryOnModule {
  /**
   * @param options - The handler from `createTryOnHandler`.
   * @returns A dynamic module with the controller and service.
   */
  static register(options: { handler: TryOnHandler }): DynamicModule {
    return {
      module: TryOnModule,
      controllers: [TryOnController],
      providers: [{ provide: TRYON_HANDLER, useValue: options.handler }, TryOnService],
      exports: [TryOnService],
    };
  }
}
