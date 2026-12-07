import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { AccountStatus } from '@prisma/client';
import { Server, Socket } from 'socket.io';
import { hashToken } from '../common/auth-context';
import { loadConfig } from '../common/env';
import { PrismaService } from '../prisma/prisma.service';
import { MessagingService } from './messaging.service';

@WebSocketGateway({
  cors: {
    origin: true,
    credentials: true,
  },
})
export class MessagingGateway implements OnGatewayConnection {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(MessagingGateway.name);
  private readonly config = loadConfig();

  constructor(
    private readonly prisma: PrismaService,
    private readonly messagingService: MessagingService,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    try {
      const cookieHeader = client.handshake.headers.cookie || '';
      const token = this.extractCookie(
        cookieHeader,
        this.config.sessionCookieName,
      );
      if (!token) {
        client.disconnect(true);
        return;
      }

      const session = await this.prisma.session.findUnique({
        where: { tokenHash: hashToken(token) },
        include: { user: true },
      });

      if (
        !session ||
        session.revokedAt !== null ||
        session.expiresAt.getTime() <= Date.now() ||
        session.user.status !== AccountStatus.ACTIVE
      ) {
        client.disconnect(true);
        return;
      }

      client.data.userId = session.user.id;
      client.join(`user:${session.user.id}`);
    } catch (err) {
      this.logger.warn(`Socket auth failed: ${String(err)}`);
      client.disconnect(true);
    }
  }

  @SubscribeMessage('conversation:join')
  async handleJoin(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { conversationId: string },
  ) {
    const userId = client.data.userId as string | undefined;
    if (!userId || !payload?.conversationId) return { ok: false };
    try {
      await this.messagingService.assertMember(userId, payload.conversationId);
      client.join(`conversation:${payload.conversationId}`);
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }

  @SubscribeMessage('conversation:send')
  async handleSend(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { conversationId: string; body: string },
  ) {
    const userId = client.data.userId as string | undefined;
    if (!userId || !payload?.conversationId || !payload?.body?.trim()) {
      return { ok: false };
    }
    const result = await this.messagingService.sendMessage(
      userId,
      payload.conversationId,
      payload.body.trim(),
    );
    this.broadcastMessage(
      payload.conversationId,
      result.memberIds,
      result.message,
    );
    return { ok: true, message: result.message };
  }

  broadcastMessage(
    conversationId: string,
    memberIds: string[],
    message: unknown,
  ): void {
    if (!this.server) return;
    this.server.to(`conversation:${conversationId}`).emit('message:new', message);
    for (const memberId of memberIds) {
      this.server.to(`user:${memberId}`).emit('message:new', message);
    }
  }

  private extractCookie(header: string, name: string): string | null {
    const parts = header.split(';');
    for (const part of parts) {
      const [k, ...rest] = part.trim().split('=');
      if (k === name) {
        return decodeURIComponent(rest.join('='));
      }
    }
    return null;
  }
}
