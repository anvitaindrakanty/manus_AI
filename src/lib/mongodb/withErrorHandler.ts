import {NextResponse} from "next/server";
import {connectDB} from "./mongodb";
export function withErrorHandler<T extends (...args:any[])=> Promise<any>>(fn:T): T{
    return (async (...args:any[])=>{
        try{
        await connectDB();
        return await fn(...args);
    } catch(error:any){
        console.error("server error", error.message);
        const message=error?.message || "internal server error";
        return NextResponse.json(
            {
                error:message
            },
            {status:error?.status || 500}
        );
    }
    }) as T;
}