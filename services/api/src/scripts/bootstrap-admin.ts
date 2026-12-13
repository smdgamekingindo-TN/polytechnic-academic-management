import 'dotenv/config';
import argon2 from 'argon2';
import { prisma } from '../db/prisma.js';

const collegeName = process.env.BOOTSTRAP_COLLEGE_NAME?.trim();
const collegeCode = process.env.BOOTSTRAP_COLLEGE_CODE?.trim();
const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
const fullName = process.env.BOOTSTRAP_ADMIN_NAME?.trim();
const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;

if (!collegeName || !email || !fullName || !password || password.length < 12) {
  throw new Error('Set BOOTSTRAP_COLLEGE_NAME, BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_NAME and a BOOTSTRAP_ADMIN_PASSWORD of at least 12 characters.');
}

try {
  const userCount = await prisma.user.count();
  if (userCount !== 0) {
    throw new Error('Bootstrap refused: an account already exists. Use the authenticated admin account-provisioning endpoint.');
  }

  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const user = await prisma.$transaction(async (tx) => {
    const college = await tx.college.create({
      data: collegeCode ? { name: collegeName, code: collegeCode } : { name: collegeName },
    });
    return tx.user.create({
      data: {
        collegeId: college.id,
        email,
        fullName,
        passwordHash,
        role: 'ADMIN',
      },
      select: { id: true, email: true, collegeId: true },
    });
  });

  console.info('Initial PAMS administrator created:', user);
} finally {
  await prisma.$disconnect();
}
