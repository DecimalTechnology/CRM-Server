
import type { Request, Response, NextFunction } from "express";
import mongoose from "mongoose";
import { z } from "zod";

interface CustomError extends Error {
  statusCode?: number;
  status?: number;
}

interface MongoDuplicateKeyError extends Error {
  code: number;
  keyValue?: Record<string, unknown>;
}

export const errorHandler = (
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void => {
  let statusCode = 500;
  let message = "Internal Server Error";

  // Handle custom application errors
  if (err instanceof Error) {
    const customError = err as CustomError;

    statusCode =
      customError.statusCode ?? customError.status ?? 500;

    message = err.message || "Internal Server Error";
  }

  // Handle Mongoose validation errors
  if (err instanceof mongoose.Error.ValidationError) {
    statusCode = 400;

    message = Object.values(err.errors)
      .map((error) => `${error.path}: ${error.message}`)
      .join(", ");
  }

  // Handle Mongoose cast errors
  else if (err instanceof mongoose.Error.CastError) {
    statusCode = 400;
    message = `Invalid ${err.path}: ${String(err.value)}`;
  }

  // Handle MongoDB duplicate key errors
  else if (
    err instanceof Error &&
    "code" in err &&
    err.code === 11000
  ) {
    statusCode = 409;

    const duplicateError = err as MongoDuplicateKeyError;

    const field = duplicateError.keyValue
      ? Object.keys(duplicateError.keyValue)[0]
      : undefined;

    message = field
      ? `Duplicate value for '${field}'.`
      : "Duplicate value already exists.";
  }

  // Handle Zod validation errors (Zod v3 and v4)
  else if (err instanceof z.ZodError) {
    statusCode = 400;

    message = err.issues
      .map((issue) => {
        const path = issue.path.join(" > ") || "Input";
        return `${path}: ${issue.message}`;
      })
      .join(", ");
  }

  // Log errors
  if (statusCode >= 500) {
    console.error("Internal Server Error:", err);
  } else {
    console.error(`\x1b[31m${message}\x1b[0m`);
  }

  // Send error response
  res.status(statusCode).json({
    success: false,
    message:
      statusCode >= 500
        ? "Internal Server Error"
        : message,
  });
};
