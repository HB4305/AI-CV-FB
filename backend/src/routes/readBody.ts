import express, { type RequestHandler } from "express";
import { AppError } from "../errors.js";

const parseJson = express.json();

// A body that cannot be read is the client's mistake, not an internal error.
export const readBody: RequestHandler = (req, res, next) => {
  parseJson(req, res, (error: unknown) => {
    next(error ? new AppError("INVALID_REQUEST", { cause: error }) : undefined);
  });
};
