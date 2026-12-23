import {
  Controller,
  Post,
  Body,
  HttpCode,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import { AuthService } from "./auth.service";
import { LoginDto } from "./dto/login.dto";
import { RegisterDto } from "./dto/register.dto";

@Controller("users")
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(private readonly authService: AuthService) {}

  @Post("register")
  @HttpCode(HttpStatus.CREATED)
  async register(@Body() dto: RegisterDto) {
    this.logger.log(
      `Incoming registration request received for phone trace: ${dto.phone}`,
    );

    const createUserPayload = {
      ...dto,
      email: dto.email || `${dto.phone}@noemail.placeholder`,
    };

    return this.authService.registartion(createUserPayload);
  }
  @Post("login")
  @HttpCode(HttpStatus.OK)
  async login(@Body() dto: LoginDto) {
    this.logger.log(
      `Incoming sign-in request received for phone trace: ${dto.phone}`,
    );
    return this.authService.login(dto);
  }
}
