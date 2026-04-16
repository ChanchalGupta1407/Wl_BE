/**
 * @swagger
 * components:
 *   schemas:
 *     CommunityPost:
 *       type: object
 *       required:
 *         - content
 *         - author
 *         - entity
 *       properties:
 *         _id:
 *           type: string
 *           description: The auto-generated ID of the post
 *         content:
 *           type: string
 *           description: The text content of the post
 *         author:
 *           type: string
 *           description: The User ID of the post creator
 *         entity:
 *           type: string
 *           description: The Entity ID where the post is made
 *         images:
 *           type: array
 *           items:
 *             type: string
 *           description: Array of image URLs attached to the post
 *         tags:
 *           type: array
 *           items:
 *             type: string
 *           description: Array of tags (e.g., #Productive)
 *         likes:
 *           type: array
 *           items:
 *             type: string
 *           description: Array of User IDs who liked the post
 *         comments:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               author:
 *                 type: string
 *               content:
 *                 type: string
 *               createdAt:
 *                 type: string
 *                 format: date-time
 *           description: Array of comment subdocuments
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updatedAt:
 *           type: string
 *           format: date-time
 */
const mongoose = require('mongoose');

const commentSchema = new mongoose.Schema(
  {
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    content: {
      type: String,
      required: true,
      trim: true,
    },
  },
  { timestamps: true },
);

const communityPostSchema = new mongoose.Schema(
  {
    content: {
      type: String,
      required: true,
      trim: true,
    },
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    entity: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Entity',
      required: function () {
        return !this.isGlobal;
      },
    },
    isGlobal: {
      type: Boolean,
      default: false,
    },
    images: [
      {
        type: String,
        trim: true,
      },
    ],
    tags: [
      {
        type: String,
        trim: true,
      },
    ],
    likes: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    comments: [commentSchema],
    poll: {
      question: { type: String, trim: true },
      options: [
        {
          text: { type: String, required: true },
          votes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
        },
      ],
      expiresAt: { type: Date },
    },
  },
  { timestamps: true },
);

// Index for efficiently fetching posts by entity
communityPostSchema.index({ entity: 1, createdAt: -1 });
communityPostSchema.index({ isGlobal: 1, createdAt: -1 });

const CommunityPost = mongoose.model('CommunityPost', communityPostSchema);

module.exports = CommunityPost;
