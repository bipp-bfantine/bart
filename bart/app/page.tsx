"use client";

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Play, RotateCcw, DollarSign, Wind, CheckCircle, AlertCircle, ArrowRight, ArrowLeft } from 'lucide-react';

// --- DATA CONFIGURATION ---

const INITIAL_BLUE_POINTS = [49, 101, 65, 25, 74, 100, 18, 31, 49, 128, 71, 100, 89, 37, 110, 20, 26, 114, 70, 3, 89, 27, 36, 101, 95, 109, 5, 52, 34, 92];
const INITIAL_YELLOW_POINTS = [3, 26, 1, 10, 24, 30, 11, 7, 22, 26, 18, 1, 24, 23, 17, 21, 26, 18, 6, 6, 20, 3, 22, 21, 21, 23, 6, 26, 10, 8];
const INITIAL_ORANGE_POINTS = [5, 4, 1, 4, 7, 4, 2, 3, 5, 5, 1, 7, 8, 2, 3, 2, 2, 8, 4, 3, 4, 6, 5, 2, 1, 1, 5, 3, 6, 7];

// 10 of each type (2=Blue, 3=Yellow, 4=Orange)
const INITIAL_MIXED_BLOCK_TYPES = [
  2, 2, 2, 2, 2, 2, 2, 2, 2, 2,
  3, 3, 3, 3, 3, 3, 3, 3, 3, 3,
  4, 4, 4, 4, 4, 4, 4, 4, 4, 4
];

const POINTS_PER_BALLOON = 5; // 5 cents

// --- TYPES ---

type GamePhase = 
  | 'INSTRUCTIONS_1' 
  | 'INSTRUCTIONS_2' 
  | 'TRAINING_INTRO'
  | 'TRAINING' 
  | 'FEEDBACK_1'
  | 'MIXED_INTRO'
  | 'MIXED'
  /*
  | 'BLUE_INTRO'
  | 'BLUE'
  | 'YELLOW_INTRO'
  | 'YELLOW'
  | 'ORANGE_INTRO'
  | 'ORANGE'
  */
  | 'FEEDBACK_FINAL';

type BlockType = 0 | 1 | 2 | 3 | 4; // 0=Training, 1=Mixed(Meta), 2=Blue, 3=Yellow, 4=Orange

interface TrialData {
  blockName: string;
  color: string;
  pumps: number;
  didExplode: boolean;
  earnings: number;
  potentialEarnings: number;
  rt: number;
}

// --- MAIN COMPONENT ---

export default function BARTTask() {
  // --- STATE ---
  
  // Game Flow
  const [phase, setPhase] = useState<GamePhase>('INSTRUCTIONS_1');
  const [trialIndex, setTrialIndex] = useState(0);
  const [maxTrials, setMaxTrials] = useState(3);
  
  // Data Queues (Mutable via refs to persist across renders easily without complex reducers)
  const blueQueue = useRef([...INITIAL_BLUE_POINTS]);
  const yellowQueue = useRef([...INITIAL_YELLOW_POINTS]);
  const orangeQueue = useRef([...INITIAL_ORANGE_POINTS]);
  const mixedTypesQueue = useRef([...INITIAL_MIXED_BLOCK_TYPES]);

  // Current Trial State
  const [pumps, setPumps] = useState(0);
  const [currentBalloonEarnings, setCurrentBalloonEarnings] = useState(0);
  const [isExploded, setIsExploded] = useState(false);
  const [isCollected, setIsCollected] = useState(false);
  const [balloonSize, setBalloonSize] = useState(100); // Base pixel size
  
  // Current Trial Configuration
  const [currentBlockType, setCurrentBlockType] = useState<BlockType>(0);
  const [currentColor, setCurrentColor] = useState<string>('green');
  const [currentExplosionPoint, setCurrentExplosionPoint] = useState<number>(10);

  // Statistics
  const [totalEarnings, setTotalEarnings] = useState(0);
  const [totalPotentialEarnings, setTotalPotentialEarnings] = useState(0);
  const [balloonCount, setBalloonCount] = useState(0);
  const [explodedCount, setExplodedCount] = useState(0);
  const [unexplodedCount, setUnexplodedCount] = useState(0);
  const [bartScoreSoFar, setBartScoreSoFar] = useState(0);
  
  // Timing
  const trialStartTime = useRef<number>(0);
  const [rtHistory, setRtHistory] = useState<number[]>([]);
  const [bartScoreArray, setBartScoreArray] = useState<number[]>([]);

  // --- INITIALIZATION & LOGIC ---

  // Helper to shuffle array (Fisher-Yates)
  const shuffle = (array: number[]) => {
    let currentIndex = array.length, randomIndex;
    while (currentIndex !== 0) {
      randomIndex = Math.floor(Math.random() * currentIndex);
      currentIndex--;
      [array[currentIndex], array[randomIndex]] = [array[randomIndex], array[currentIndex]];
    }
    return array;
  };

  // Initialize Mixed Block (shuffle once)
  useEffect(() => {
    mixedTypesQueue.current = shuffle([...INITIAL_MIXED_BLOCK_TYPES]);
  }, []);

  // Setup a new trial
  const startTrial = (type: BlockType) => {
    setPumps(0);
    setCurrentBalloonEarnings(0);
    setIsExploded(false);
    setIsCollected(false);
    setBalloonSize(100); // Reset size
    setRtHistory([]);
    trialStartTime.current = Date.now();

    // Determine Logic based on Block Type
    let actualType = type;
    
    // If mixed, pop a type from the random deck
    if (type === 1) {
      if (mixedTypesQueue.current.length > 0) {
        // We use 'shift' to mimic "remove random" because we shuffled the array at start
        actualType = mixedTypesQueue.current.shift() as BlockType; 
      } else {
        actualType = 2; // Fallback
      }
    }

    // Determine Color and Explosion Point based on Actual Type
    let expPoint = 10;
    let color = 'green'; // Default training

    if (actualType === 0) {
      // Training
      color = 'green';
      expPoint = 10;
    } else if (actualType === 2) {
      color = 'blue';
      expPoint = blueQueue.current.shift() ?? 15; // Fallback if empty
    } else if (actualType === 3) {
      color = 'yellow';
      expPoint = yellowQueue.current.shift() ?? 15;
    } else if (actualType === 4) {
      color = 'orange';
      expPoint = orangeQueue.current.shift() ?? 15;
    }

    setCurrentColor(color);
    setCurrentExplosionPoint(expPoint);
    setCurrentBlockType(type); // Keep track of the 'meta' block type (e.g. Mixed) for flow control
  };

  // --- ACTIONS ---

  const handlePump = () => {
    if (isExploded || isCollected) return;

    // Record RT
    const now = Date.now();
    const rt = now - trialStartTime.current;
    setRtHistory(prev => [...prev, rt]);
    trialStartTime.current = now; // Reset for next pump

    // Check Explosion Logic
    const nextPumpCount = pumps + 1;

    if (nextPumpCount >= currentExplosionPoint) {
      // EXPLOSION
      setIsExploded(true);
      setExplodedCount(prev => prev + 1);
      
      // Calculate Potential Earnings that were lost
      const lostPotential = (currentExplosionPoint - 1) * POINTS_PER_BALLOON;
      setTotalPotentialEarnings(prev => prev + lostPotential);
      
      setTimeout(handleTrialEnd, 1500); // Auto advance after animation
    } else {
      // SUCCESSFUL PUMP
      setPumps(nextPumpCount);
      setCurrentBalloonEarnings(prev => prev + POINTS_PER_BALLOON);
      setBalloonSize(prev => prev + 10); // Visual growth
    }
  };

  const handleCollect = () => {
    if (isExploded || isCollected || pumps === 0) return;

    setIsCollected(true);
    setUnexplodedCount(prev => prev + 1);
    setTotalEarnings(prev => prev + currentBalloonEarnings);
    setTotalPotentialEarnings(prev => prev + currentBalloonEarnings);
    
    // Update BART Score (Avg pumps on unexploded balloons)
    const newScoreArray = [...bartScoreArray, pumps];
    setBartScoreArray(newScoreArray);
    const sum = newScoreArray.reduce((a, b) => a + b, 0);
    setBartScoreSoFar(Math.round(sum / newScoreArray.length));

    setTimeout(handleTrialEnd, 1000);
  };

  const handleTrialEnd = () => {
    setBalloonCount(prev => prev + 1);

    // Save Data (Console log simulation)
    const avgRT = rtHistory.length > 0 ? Math.round(rtHistory.reduce((a,b)=>a+b,0)/rtHistory.length) : 0;
    console.log("DATA SAVED:", {
      block: phase,
      color: currentColor,
      pumps,
      result: isExploded ? 'exploded' : 'collected',
      earnings: isExploded ? 0 : currentBalloonEarnings,
      avgRT
    });

    // Check if block is done
    if (trialIndex + 1 >= maxTrials) {
      advanceBlock();
    } else {
      setTrialIndex(prev => prev + 1);
      startTrial(currentBlockType);
    }
  };

  const advanceBlock = () => {
    setTrialIndex(0);
    
    switch (phase) {
      case 'TRAINING':
        setPhase('FEEDBACK_1');
        break;
      case 'MIXED':
        setPhase('FEEDBACK_FINAL');
        break;
      /*  setPhase('BLUE_INTRO');
        break;
      case 'BLUE':
        setPhase('YELLOW_INTRO');
        break;
      case 'YELLOW':
        setPhase('ORANGE_INTRO');
        break;
      case 'ORANGE':
        setPhase('FEEDBACK_FINAL');
        break; */
      default:
        break;
    }
  };

  // --- RENDER HELPERS ---

  // Maps logical color to Tailwind classes
  const getColorClass = (c: string) => {
    switch(c) {
      case 'blue': return 'bg-blue-600 shadow-blue-400';
      case 'yellow': return 'bg-yellow-400 shadow-yellow-200';
      case 'orange': return 'bg-orange-500 shadow-orange-300';
      case 'green': return 'bg-green-500 shadow-green-300';
      default: return 'bg-gray-500';
    }
  };

  // --- SUB-COMPONENTS (Inline) ---

  const ReportScreen = ({ onContinue, title }: { onContinue: () => void, title: string }) => (
    <div className="flex flex-col items-center justify-center h-full space-y-8 bg-gray-50 p-8 text-slate-800">
      <h2 className="text-4xl font-bold mb-6">{title}</h2>
      
      <div className="grid grid-cols-2 gap-x-12 gap-y-6 text-xl bg-white p-8 rounded-xl shadow-lg border border-gray-200">
        <div className="text-right font-semibold text-gray-500">Total Earnings:</div>
        <div className="font-bold text-green-600 text-2xl">${(totalEarnings / 100).toFixed(2)}</div>
        
        <div className="text-right font-semibold text-gray-500">Potential Earnings:</div>
        <div className="font-bold text-blue-600 text-2xl">${(totalPotentialEarnings / 100).toFixed(2)}</div>
        
        <div className="text-right font-semibold text-gray-500">Missed Earnings:</div>
        <div className="font-bold text-red-500">${((totalPotentialEarnings - totalEarnings) / 100).toFixed(2)}</div>
        
        <div className="h-px bg-gray-200 col-span-2 my-2"></div>

        <div className="text-right font-semibold text-gray-500">Balloons Popped:</div>
        <div className="font-bold text-red-600">{explodedCount}</div>

        <div className="text-right font-semibold text-gray-500">Balloons Collected:</div>
        <div className="font-bold text-green-600">{unexplodedCount}</div>

        <div className="text-right font-semibold text-gray-500">Avg. Pumps (Safe):</div>
        <div className="font-bold">{bartScoreSoFar}</div>
      </div>

      <button 
        onClick={onContinue}
        className="mt-8 px-8 py-3 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xl font-semibold transition-colors flex items-center gap-2"
      >
        Continue <ArrowRight />
      </button>
    </div>
  );

  const InstructionScreen = ({ title, text, onNext, onPrev, showStart }: any) => (
    <div className="flex flex-col items-center justify-center h-full p-12 bg-slate-50 text-slate-800 text-center">
      <h1 className="text-4xl font-bold mb-8 text-blue-800">{title}</h1>
      <div className="max-w-2xl text-xl leading-relaxed mb-12 space-y-4">
        {text.map((t: string, i: number) => <p key={i}>{t}</p>)}
      </div>
      <div className="flex gap-4">
        {onPrev && (
          <button onClick={onPrev} className="px-6 py-3 border-2 border-slate-300 hover:bg-slate-200 rounded-lg text-lg font-semibold flex items-center gap-2">
            <ArrowLeft size={20} /> Previous
          </button>
        )}
        {onNext && (
          <button onClick={onNext} className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-lg font-semibold flex items-center gap-2">
            Next <ArrowRight size={20} />
          </button>
        )}
        {showStart && (
          <button onClick={showStart} className="px-8 py-3 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xl font-bold flex items-center gap-2 shadow-lg">
            Start <Play size={24} />
          </button>
        )}
      </div>
    </div>
  );

  // --- MAIN RENDERER ---

  const renderGameContent = () => {
    return (
      <div className="relative w-full h-full bg-slate-100 flex flex-col overflow-hidden select-none">
        
        {/* Top Info Bar */}
        <div className="absolute top-4 right-4 flex flex-col items-end space-y-2 text-slate-700">
            <div className="bg-white px-4 py-2 rounded-lg shadow-sm border border-slate-200">
                <span className="text-sm font-uppercase text-slate-400 font-bold mr-2">TOTAL</span>
                <span className="text-2xl font-mono font-bold text-green-600">${(totalEarnings / 100).toFixed(2)}</span>
            </div>
            <div className="bg-white px-4 py-2 rounded-lg shadow-sm border border-slate-200">
                <span className="text-sm font-uppercase text-slate-400 font-bold mr-2">BALLOON #</span>
                <span className="text-xl font-mono font-bold text-slate-800">{balloonCount + 1}</span>
            </div>
        </div>

        {currentColor === 'green' && (
             <div className="absolute top-4 left-4 bg-green-100 text-green-800 px-4 py-2 rounded font-bold border border-green-200">
                 TRAINING BLOCK
             </div>
        )}

        {/* Center: The Balloon */}
        <div className="flex-1 flex items-center justify-center relative">
            
            {/* Feedback Messages */}
            {isExploded && (
                <div className="absolute z-20 flex flex-col items-center animate-bounce-in">
                    <AlertCircle size={80} className="text-red-500 mb-2" />
                    <h2 className="text-4xl font-bold text-red-600 uppercase tracking-wider">BANG!</h2>
                    <p className="text-lg text-red-400 font-semibold">Earnings Lost</p>
                </div>
            )}
            
            {isCollected && (
                <div className="absolute z-20 flex flex-col items-center animate-fade-in-up">
                    <CheckCircle size={80} className="text-green-500 mb-2" />
                    <h2 className="text-4xl font-bold text-green-600">COLLECTED!</h2>
                    <p className="text-2xl text-green-700 font-mono mt-1">+ ${(currentBalloonEarnings/100).toFixed(2)}</p>
                </div>
            )}

            {/* The Balloon Graphic */}
            {!isExploded && !isCollected && (
                <div className="relative flex items-center justify-center transition-all duration-200 ease-out"
                     style={{ 
                         width: `${balloonSize}px`, 
                         height: `${balloonSize}px` 
                     }}>
                    <div className={`w-full h-full rounded-full shadow-inner border-4 border-black/10 transition-colors duration-300 ${getColorClass(currentColor)}`}>
                        <div className="absolute top-1/4 right-1/4 w-1/4 h-1/4 bg-white/30 rounded-full blur-sm"></div>
                    </div>
                    
                    {/* Value Inside Balloon */}
                    <div className="absolute font-bold text-white drop-shadow-md text-xl">
                        ${(currentBalloonEarnings / 100).toFixed(2)}
                    </div>
                </div>
            )}
            
            {/* Explosion Graphic */}
            {isExploded && (
                 <div className="relative w-64 h-64 flex items-center justify-center">
                    <div className="absolute w-full h-full bg-orange-500 rotate-45 scale-0 animate-ping rounded-lg opacity-50"></div>
                     <div className="absolute w-48 h-48 bg-red-600 rotate-12 rounded-full opacity-80 animate-pulse"></div>
                 </div>
            )}
        </div>

        {/* Bottom: Controls */}
        <div className="h-32 bg-white border-t border-slate-200 flex items-center justify-center gap-8 p-4 z-10">
            
            {/* Collect Button */}
            <button 
                disabled={pumps === 0 || isExploded || isCollected}
                onClick={handleCollect}
                className={`
                    flex flex-col items-center justify-center w-40 h-24 rounded-xl border-b-4 transition-all
                    ${pumps === 0 || isExploded || isCollected 
                        ? 'bg-slate-100 text-slate-300 border-slate-200 cursor-not-allowed' 
                        : 'bg-yellow-100 text-yellow-700 border-yellow-300 hover:bg-yellow-200 active:border-b-0 active:translate-y-1'
                    }
                `}
            >
                <DollarSign size={32} />
                <span className="font-bold text-lg">COLLECT</span>
            </button>

            {/* Pump Button */}
            <button 
                disabled={isExploded || isCollected}
                onClick={handlePump}
                className={`
                    flex flex-col items-center justify-center w-64 h-24 rounded-xl border-b-4 transition-all
                    ${isExploded || isCollected
                        ? 'bg-slate-100 text-slate-300 border-slate-200 cursor-not-allowed'
                        : 'bg-blue-600 text-white border-blue-800 hover:bg-blue-500 active:border-b-0 active:translate-y-1 shadow-lg shadow-blue-200'
                    }
                `}
            >
                <Wind size={32} className="mb-1"/>
                <span className="font-bold text-xl tracking-wide">PUMP BALLOON</span>
            </button>
            
        </div>
      </div>
    );
  };

  // --- RENDER SWITCH ---

  return (
    <div className="w-full h-screen bg-black flex items-center justify-center p-4">
      <div className="aspect-video w-full max-w-[1400px] bg-white shadow-2xl overflow-hidden rounded-xl relative">
        
        {phase === 'INSTRUCTIONS_1' && (
          <InstructionScreen 
            title="The Balloon Game"
            text={[
              "Welcome to the Balloon Analogue Risk Task.",
              "You will see a balloon on the screen.",
              "Click the 'PUMP BALLOON' button to inflate the balloon.",
              "Each pump earns you 5 cents into a temporary bank."
            ]}
            onNext={() => setPhase('INSTRUCTIONS_2')}
          />
        )}

        {phase === 'INSTRUCTIONS_2' && (
          <InstructionScreen 
            title="Risks & Rewards"
            text={[
              "However, at some point, the balloon will EXPLODE.",
              "If it explodes, you lose the money in the temporary bank for that balloon.",
              "Click 'COLLECT' at any time to stop pumping and move the money to your permanent bank.",
              "Your goal is to earn as much money as possible."
            ]}
            onPrev={() => setPhase('INSTRUCTIONS_1')}
            showStart={() => setPhase('TRAINING_INTRO')}
          />
        )}

        {phase === 'TRAINING_INTRO' && (
          <InstructionScreen 
            title="Training Block"
            text={["We will start with 3 practice trials.", "These balloons are GREEN."]}
            showStart={() => {
              setMaxTrials(3);
              setTrialIndex(0);
              setPhase('TRAINING');
              startTrial(0);
            }}
          />
        )}

        {phase === 'TRAINING' && renderGameContent()}

        {phase === 'FEEDBACK_1' && (
            <ReportScreen 
                title="Training Complete" 
                onContinue={() => setPhase('MIXED_INTRO')} 
            />
        )}

        {phase === 'MIXED_INTRO' && (
           <InstructionScreen 
           title="Part 2: Mixed Colors"
           text={[
             "Now the real game begins.",
             "You will see balloons of different colors (Blue, Yellow, Orange).",
             "Different colors may have different explosion probabilities.",
             "There are 30 trials in this block."
           ]}
           showStart={() => {
             setMaxTrials(30);
             setTrialIndex(0);
             setPhase('MIXED');
             startTrial(1);
           }}
         />
        )}

        {phase === 'MIXED' && renderGameContent()}

        {/*}
        

        {phase === 'BLUE_INTRO' && (
           <InstructionScreen 
           title="Part 3: Blue Block"
           text={["Next, you will see a series of only BLUE balloons.", "There are 20 trials."]}
           showStart={() => {
             setMaxTrials(20);
             setTrialIndex(0);
             setPhase('BLUE');
             startTrial(2);
           }}
         />
        )}
        {phase === 'BLUE' && renderGameContent()}

        {phase === 'YELLOW_INTRO' && (
           <InstructionScreen 
           title="Part 4: Yellow Block"
           text={["Next, you will see a series of only YELLOW balloons.", "There are 20 trials."]}
           showStart={() => {
             setMaxTrials(20);
             setTrialIndex(0);
             setPhase('YELLOW');
             startTrial(3);
           }}
         />
        )}
        {phase === 'YELLOW' && renderGameContent()}

        {phase === 'ORANGE_INTRO' && (
           <InstructionScreen 
           title="Part 5: Orange Block"
           text={["Next, you will see a series of only ORANGE balloons.", "There are 20 trials."]}
           showStart={() => {
             setMaxTrials(20);
             setTrialIndex(0);
             setPhase('ORANGE');
             startTrial(4);
           }}
         />
        )}
        {phase === 'ORANGE' && renderGameContent()}

        */}

        {phase === 'FEEDBACK_FINAL' && (
            <ReportScreen 
                title="Experiment Complete" 
                onContinue={() => alert("Experiment finished. Thank you!")} 
            />
        )}

      </div>
    </div>
  );
}