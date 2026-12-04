```markdown
# GPT-Agent

A Node.js/Express-based chat application with AI-powered agent capabilities, user authentication, and message management.

## Overview

GPT-Agent is a full-stack chat application built with Express.js and MongoDB, featuring:
- User authentication with JWT and bcrypt encryption
- Real-time chat functionality
- AI-powered responses using OpenRouter API
- Message management (create, read, edit, delete)
- Secure session handling with cookies

## Tech Stack

- **Backend**: Express.js 5.x
- **Database**: MongoDB with Mongoose ODM
- **Authentication**: JWT (jsonwebtoken) & bcrypt
- **AI Integration**: OpenRouter SDK
- **Validation**: Zod
- **Environment**: Node.js with ES modules

## Project Structure

```
GPT-Agent/
├── config/              # Configuration files
├── controllers/         # Request handlers
├── middlewares/         # Express middlewares
├── model/              # Database models (Mongoose schemas)
├── routes/             # API route definitions
├── service/            # Business logic layer
├── utils/              # Utility functions
├── validators/         # Input validation schemas
├── index.js            # Application entry point
├── package.json        # Dependencies
└── .gitignore          # Git ignore rules
```

## Installation

1. **Clone the repository**
```bash
git clone https://github.com/aditya-agarwal2003/GPT-Agent.git
cd GPT-Agent
```

2. **Install dependencies**
```bash
npm install
```

3. **Setup environment variables**
Create a `.env` file in the root directory with:
```
PORT=3000
MONGODB_URI=<your-mongodb-connection-string>
JWT_SECRET=<your-jwt-secret>
OPENROUTER_API_KEY=<your-openrouter-api-key>
```

4. **Start the server**
```bash
npm start
```

The server will start listening on the specified PORT (default: 3000).

## API Endpoints

### User Routes (`/user`)
- `POST /user/signup` - Register a new user
- `POST /user/login` - Authenticate user
- `POST /user/logout` - End user session
- `GET /user/profile` - Get user profile

### Chat Routes (`/chat`)
- `GET /chat/getRecentChat` - Retrieve recent conversations
- `GET /chat/:id` - Get specific chat by ID

### Message Routes (`/msg`)
- `POST /msg/create` - Send a new message
- `GET /msg/read` - Retrieve messages
- `PATCH /msg/edit` - Edit a message
- `DELETE /msg/delete` - Delete a message

## Key Dependencies

| Package | Version | Purpose |
|---------|---------|---------|
| express | ^5.2.1 | Web framework |
| mongoose | ^9.8.1 | MongoDB ODM |
| jsonwebtoken | ^9.0.3 | JWT authentication |
| bcrypt | ^6.0.0 | Password hashing |
| @openrouter/sdk | ^1.2.17 | AI API integration |
| zod | ^4.4.3 | Schema validation |
| dotenv | ^17.4.2 | Environment variables |
| cookie-parser | ^1.4.7 | Cookie handling |

## Features

✨ **User Authentication**
- Secure registration and login
- Password encryption with bcrypt
- JWT-based session management
- Cookie-based authentication

💬 **Chat Management**
- Create and retrieve conversations
- Real-time message handling
- Chat history

📝 **Message Operations**
- Send messages
- Edit existing messages
- Delete messages
- Read receipts

🤖 **AI Integration**
- OpenRouter API integration
- AI-powered chat responses
- Extensible agent capabilities

🔒 **Security**
- Input validation with Zod
- Password encryption
- JWT token verification
- Secure cookie handling

## Getting Started

1. Ensure MongoDB is running and accessible
2. Set up your environment variables
3. Install dependencies: `npm install`
4. Start the server: `npm start`
5. Test the API endpoints using a tool like Postman or curl

## Development

The project follows a layered architecture:
- **Controllers**: Handle HTTP requests and responses
- **Services**: Contain business logic
- **Models**: Define database schemas
- **Routes**: Define API endpoints
- **Middlewares**: Authentication, validation, and error handling
- **Validators**: Zod schemas for input validation
- **Utils**: Helper functions

## Environment Variables

Required environment variables in `.env`:
- `PORT` - Server port (default: 3000)
- `MONGODB_URI` - MongoDB connection string
- `JWT_SECRET` - Secret key for JWT signing
- `OPENROUTER_API_KEY` - API key for OpenRouter AI service

## Error Handling

The application includes middleware for:
- Request validation
- Authentication verification
- Error handling and logging

## Contributing

Feel free to fork this repository and submit pull requests for any improvements.

## License

ISC

## Author

[Aditya Agarwal](https://github.com/aditya-agarwal2003)

---

For more information or issues, please open an issue on the [GitHub repository](https://github.com/aditya-agarwal2003/GPT-Agent).
```