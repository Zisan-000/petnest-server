require("dotenv").config();
const express = require("express");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
const app = express();
const port = process.env.PORT || 5000;

const cors = require("cors");
const { createRemoteJWKSet, jwtVerify } = require("jose-cjs");
const uri = `mongodb+srv://${process.env.DB_USERNAME}:${process.env.DB_PASSWORD}@cluster0.tfpkery.mongodb.net/?appName=Cluster0`;
const allowedOrigin = process.env.CLIENT_URL || "http://localhost:3000";
app.use(
  cors({
    origin: allowedOrigin,
    credentials: true, // Crucial for letting headers pass cross-domain safely
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);

app.use(express.json());

app.get("/", (req, res) => {
  res.send("Hello World!");
});

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

const JWKS = createRemoteJWKSet(
  new URL(`${process.env.CLIENT_URL || "http://localhost:3000"}/api/auth/jwks`),
);

const verifyToken = async (req, res, next) => {
  const authHeader = req?.headers.authorization;
  if (!authHeader) {
    return res.status(401).json({ message: "Unauthorized" });
  }
  const token = authHeader.split(" ")[1];
  if (!token) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  try {
    const { payload } = await jwtVerify(token, JWKS);
    //console.log(payload);
    next();
  } catch (error) {
    return res.status(403).json({ message: "Forbidden" });
  }
};

async function run() {
  try {
    // Connect the client to the server	(optional starting in v4.7)
    // await client.connect();

    const database = client.db("petnest");
    const usersCollection = database.collection("pets");
    const adoptionsCollection = database.collection("adoptions");

    app.get("/pets", async (req, res) => {
      try {
        const { name, species } = req.query;
        let query = {};

        if (name && name.trim() !== "") {
          query.petName = {
            $regex: name.trim(),
            $options: "i",
          };
        }

        if (species && species.trim() !== "") {
          const speciesArray = species.split(",");

          const speciesPattern = speciesArray.join("|");

          query.species = {
            $regex: `^(${speciesPattern})$`,
            $options: "i",
          };
        }

        const cursor = usersCollection.find(query);
        const result = await cursor.toArray();

        res.send(result);
      } catch (error) {
        //console.error("Error fetching filtered pets:", error);
        res.status(500).send({ message: "Server error while searching pets." });
      }
    });

    app.get("/pets/:id", verifyToken, async (req, res) => {
      const id = req.params.id;
      const query = { _id: new ObjectId(id) };
      const result = await usersCollection.findOne(query);
      res.send(result);
    });

    app.post("/pets", verifyToken, async (req, res) => {
      const pet = req.body;
      const result = await usersCollection.insertOne(pet);
      res.send(result);
    });

    app.post("/adoptions", verifyToken, async (req, res) => {
      const adoption = req.body;
      const result = await adoptionsCollection.insertOne(adoption);
      res.send(result);
    });

    app.delete("/adoptions/:id", verifyToken, async (req, res) => {
      try {
        const { id } = req.params;

        if (!ObjectId.isValid(id)) {
          return res
            .status(400)
            .send({ success: false, message: "Invalid Request ID format." });
        }

        const query = { _id: new ObjectId(id) };
        const result = await adoptionsCollection.deleteOne(query);

        if (result.deletedCount === 0) {
          return res
            .status(404)
            .send({ success: false, message: "Request not found." });
        }

        res.send({ success: true, message: "Request cancelled successfully." });
      } catch (error) {
        //console.error("Error cancelling request:", error);
        res.status(500).send({
          success: false,
          message: "Server error during cancellation.",
        });
      }
    });

    app.get("/adoptions", async (req, res) => {
      try {
        const result = await adoptionsCollection.find().toArray();
        res.send(result);
      } catch (error) {
        //console.error("Error fetching adoptions registry logs:", error);
        res.status(500).send({
          message: "Server error pulling adoptions register data.",
          error: error.message,
        });
      }
    });

    // Update adoption request status (Approve / Reject)
    app.put("/adoptions/:id", async (req, res) => {
      try {
        const { id } = req.params;
        const { status } = req.body;

        if (!ObjectId.isValid(id)) {
          return res
            .status(400)
            .send({ message: "Invalid Request ID format." });
        }

        const query = { _id: new ObjectId(id) };
        const updateDoc = {
          $set: {
            status: status,
            updatedAt: new Date().toISOString(),
          },
        };

        // Assuming you named your collection variable adoptionsCollection
        const result = await adoptionsCollection.updateOne(query, updateDoc);

        if (result.matchedCount === 0) {
          return res
            .status(404)
            .send({ message: "Adoption request not found." });
        }

        res.send({ success: true, message: `Request successfully ${status}!` });
      } catch (error) {
        //console.error("Error updating adoption status:", error);
        res
          .status(500)
          .send({ message: "Server error updating request status." });
      }
    });

    // 1. FIXED PUT ROUTE: Now targets usersCollection properly
    app.put("/pets/:id", async (req, res) => {
      try {
        const { id } = req.params;
        const updatedData = req.body;

        delete updatedData._id;

        if (!ObjectId.isValid(id)) {
          return res
            .status(400)
            .send({ message: "Invalid MongoDB Document ID format." });
        }

        const query = { _id: new ObjectId(id) };

        const updateDoc = {
          $set: {
            ...updatedData,
            updatedAt: new Date().toISOString(),
          },
        };

        const result = await usersCollection.updateOne(query, updateDoc);

        if (result.matchedCount === 0) {
          return res
            .status(404)
            .send({ message: "Pet listing not found in database catalog." });
        }

        res.send({
          success: true,
          message: "Pet listing updated successfully!",
          modifiedCount: result.modifiedCount,
        });
      } catch (error) {
        //console.error("Error updating pet listing:", error);
        res.status(500).send({
          message: "Server error updating listing",
          error: error.message,
        });
      }
    });

    app.delete("/pets/:id", async (req, res) => {
      try {
        const { id } = req.params;

        if (!ObjectId.isValid(id)) {
          return res
            .status(400)
            .send({ message: "Invalid MongoDB Document ID format." });
        }
        const query = { _id: new ObjectId(id) };

        const result = await usersCollection.deleteOne(query);

        if (result.deletedCount === 0) {
          return res
            .status(404)
            .send({ message: "Listing not found or already deleted." });
        }

        res.send({
          success: true,
          message: "Listing removed from database completely.",
        });
      } catch (error) {
        //console.error("Error deleting pet listing:", error);
        res.status(500).send({
          message: "Server error deleting listing",
          error: error.message,
        });
      }
    });

    // Send a ping to confirm a successful connection
    // await client.db("admin").command({ ping: 1 });
    console.log(
      "Pinged your deployment. You successfully connected to MongoDB!",
    );
  } finally {
    // Ensures that the client will close when you finish/error
    // await client.close();
  }
}
run().catch(console.dir);

app.listen(port, () => {
  //console.log(`Example app listening on port ${port}`);
});
