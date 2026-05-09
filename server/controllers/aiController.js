import OpenAI from "openai";
import sql from "../configs/db.js";
import { clerkClient, getAuth } from "@clerk/express";
import axios from "axios";
import { v2 as cloudinary } from "cloudinary";  
import fs from 'fs'; 
import pdf from "pdf-parse/lib/pdf-parse.js";
import Replicate from 'replicate'; // text to video

const replicate = new Replicate({
    auth: process.env.REPLICATE_API_KEY,
});


const AI = new OpenAI({
    apiKey: process.env.GEMINI_API_KEY,
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/"
});



export const generateArticles = async (req, res)=>{
    try{
        const { userId } = getAuth(req);
        const { prompt, length } = req.body;
        const plan = req.plan;
        const free_usage = req.free_usage;

        if(plan !== 'premium' && free_usage >=10){
            return res.json({success: false, message: "Limit reached. Upgrade to continue."})
        }
        const response = await AI.chat.completions.create({
    model: "gemini-3-flash-preview",
    messages: [
          {
            role: "user",
            content: prompt,
        },
    ], 
    temperature: 0.7,
    max_tokens: length,

    });

    const content = response.choices[0].message.content;

    await sql` INSERT INTO creations (user_id, prompt, content, type) 
    VALUES (${userId}, ${prompt}, ${content},'article')` ;

    if(plan !== 'premium') {
        await clerkClient.users.updateUserMetadata(userId, {
            privateMetadata: {
                free_usage: free_usage + 1
            }

        })
    }
       res.json({success: true, content})
   
    } catch (error) {
        console.log(error.message)
        res.json({success: false, message: error.message})

    }
}

export const generateBlogTitle = async (req, res)=>{
    try{
        
      
       //const { userId } = req.auth();
       const { userId } = getAuth(req);
        const { prompt } = req.body;
        const plan = req.plan;
        const free_usage = req.free_usage;

        if(plan !== 'premium' && free_usage >=10){
            return res.json({success: false, message: "Limit reached. Upgrade to continue."})
        }
        const response = await AI.chat.completions.create({
         model: "gemini-3-flash-preview",
      
   
        messages: [
          {
            role: "user",
            content: prompt,  
        }
    ], 
    temperature: 0.7,
    max_tokens: 1000,

    });

    const content = response.choices[0].message.content;

    await sql` INSERT INTO creations (user_id, prompt, content, type) 
    VALUES (${userId}, ${prompt}, ${content},'blog-title')` ;

    if(plan !== 'premium') {
        await clerkClient.users.updateUserMetadata(userId, {
            privateMetadata: {
                free_usage: free_usage + 1
            }

        })
    }
       res.json({success: true, content})  

    } catch (error) {
        console.log(error.message)
        res.json({success: false, message: error.message})

    }
}


export const generateImage = async (req, res) => {
  try {
   // const { userId } = req.auth();
    const { userId } = getAuth(req);
    const { prompt, publish } = req.body;
    const plan = req.plan;

    if (plan !== "premium") {
      return res.json({
        succes: false,
        message: "This feature is only available for premium subscriptions",
      });
    }

    const formData = new FormData();
    formData.append("prompt", prompt);
    const { data } = await axios.post(
      "https://clipdrop-api.co/text-to-image/v1",
      formData,
      {
        headers: { "x-api-key": process.env.CLIPDROP_API_KEY },
        responseType: "arraybuffer",
      }
    );

    const base64Image = `data:image/png;base64,${Buffer.from(
      data,
      "binary"
    ).toString("base64")}`;

    const { secure_url } = await cloudinary.uploader.upload(base64Image);

    await sql` INSERT INTO creations (user_id, prompt, content, type, publish) VALUES (${userId}, ${prompt}, ${secure_url}, 'image', ${
      publish ?? false
    }) `;

    res.json({ success: true, content: secure_url });
  } catch (error) {
    console.log(error.message);
    res.json({ success: false, message: error.message });
  }
};
   

export const removeImageBackground = async (req, res) => {
  try {
    //const { userId } = req.auth();
    const { userId } = getAuth(req);
    const image = req.file;    
    const plan = req.plan;

    if (plan !== "premium") {
      return res.json({
        succes: false,
        message: "This feature is only available for premium subscriptions",
      });
    }

    const { secure_url } = await cloudinary.uploader.upload(image.path, {
        transformation: [
            { 
                effect: 'background_removal',
                background_removal: 'remove_the_background'
             }
        ]
    }) 

    await sql` INSERT INTO creations (user_id, prompt, content, type) 
    VALUES (${userId}, 'Remove background from image', ${secure_url}, 'image')`;

    res.json({ success: true, content: secure_url });
    
  } catch (error) {
    console.log(error.message);
    res.json({ success: false, message: error.message });
  }
};
   

export const removeImageObject = async (req, res) => {
  try {
    //const { userId } = req.auth();
    const { userId } = getAuth(req);
    const { object } = req.body;
    const image = req.file;    
    const plan = req.plan;

    if (plan !== "premium") {
      return res.json({
        succes: false,
        message: "This feature is only available for premium subscriptions",
      });
    }

    const { public_id } = await cloudinary.uploader.upload(image.path)
    
    
    const imageUrl = cloudinary.url(public_id, {
        transformation: [{effect: `gen_remove:${object}`}],
        resource_type: 'image'
    })


    await sql` INSERT INTO creations (user_id, prompt, content, type) 
    VALUES (${userId}, ${`Removed  ${object} from image`}, ${imageUrl}, 'image')`;

    res.json({ success: true, content: imageUrl });

     
  } catch (error) {
    console.log(error.message);
    res.json({ success: false, message: error.message });
  }
};

     export const generateVideo = async (req, res) => {
    try {
        const { userId } = getAuth(req);
        const { prompt } = req.body;
        const plan = req.plan;

        if (plan !== "premium") {
            return res.json({
                success: false,
                message: "This feature is only available for premium subscriptions",
            });
        }

        const output = await replicate.run(
            "minimax/video-01",
            { input: { prompt } }
        );

        //  ReadableStream ko buffer mein convert karo
        const chunks = [];
        for await (const chunk of output) {
            chunks.push(chunk);
        }
        const buffer = Buffer.concat(chunks);

        //  Cloudinary pe upload karo
        const uploadResult = await new Promise((resolve, reject) => {
            cloudinary.uploader.upload_stream(
                { resource_type: 'video' },
                (error, result) => {
                    if (error) reject(error);
                    else resolve(result);
                }
            ).end(buffer);
        });

        const videoUrl = uploadResult.secure_url;

        await sql`INSERT INTO creations (user_id, prompt, content, type, publish) 
        VALUES (${userId}, ${prompt}, ${videoUrl}, 'video', true)`;

        res.json({ success: true, content: videoUrl });

    } catch (error) {
        console.log(error.message);
        res.json({ success: false, message: error.message });
    }
};

  export const resumeReview = async (req, res) => {
  try {
    //const { userId } = req.auth();
    const { userId } = getAuth(req);
    const resume = req.file;
    const plan = req.plan;

    if (plan !== "premium") {
      return res.json({
        succes: false,
        message: "This feature is only available for premium subscriptions",
      });
    }

    if (resume.size > 5 * 1024 * 1024) {
      return res.json({
        success: false,
        message: "Resume file size exceeds allowed size (5MB).",
      });
    }

    const dataBuffer = fs.readFileSync(resume.path);
    const pdfData = await pdf(dataBuffer);

    const prompt = `Review the following resume and provide constructive feedback on its strengths, weaknesses, and areas for improvement. Resume Content:\n\n${pdfData.text}`;

    const response = await AI.chat.completions.create({
      model: "gemini-3-flash-preview",
      
      messages: [{ role: "user", content: prompt }],
      temperature: 0.7,
      max_tokens: 1000,
    });

    const content = response.choices[0].message.content;

    await sql` INSERT INTO creations (user_id, prompt, content, type) VALUES (${userId}, 'Review the uploaded resume', ${content}, 'resume-review') `;

    res.json({ success: true, content });
  } catch (error) {
    console.log(error.message);
    res.json({ success: false, message: error.message });
  }
  
};
   


    
    