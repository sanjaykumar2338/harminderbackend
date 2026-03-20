import jwt from 'jsonwebtoken';

export interface AuthTokenPayload {
  sub: string;
  email: string;
}

export const signAuthToken = (payload: AuthTokenPayload, secret: string) =>
  jwt.sign(payload, secret, {
    algorithm: 'HS256',
    expiresIn: '7d'
  });

export const verifyAuthToken = (token: string, secret: string) =>
  jwt.verify(token, secret) as AuthTokenPayload;
