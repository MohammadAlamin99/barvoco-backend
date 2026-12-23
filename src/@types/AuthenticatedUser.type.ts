import { UserStatus } from "@prisma/client";

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: string;
  avatar: string | null;
  status: UserStatus;
}
