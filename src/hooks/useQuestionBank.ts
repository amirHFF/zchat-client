import { useState } from "react";
import { searchQuestions } from "../services/questionBankApi";
import type { SearchRequest, SearchResponse } from "../components/questionBankTypes";
export function useQuestionBank() { const [data,setData]=useState<SearchResponse|null>(null); const [loading,setLoading]=useState(false); const [error,setError]=useState(false); async function search(body:SearchRequest){setLoading(true);setError(false);try{setData(await searchQuestions(body));}catch{setError(true);setData(null);}finally{setLoading(false);}} return {data,loading,error,search}; }
